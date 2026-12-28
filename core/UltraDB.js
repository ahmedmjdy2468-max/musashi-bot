import {
    readFileSync, writeFileSync, renameSync, existsSync, mkdirSync,
    copyFileSync, openSync, closeSync, fsyncSync, unlinkSync, statSync, realpathSync,
} from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// One live instance per database file *within this process*, keyed by
// canonical path. The real bot creates exactly one UltraDB (index.js,
// guarded by `if (!global.db)`) and sub-bots share that global instance,
// so a second construction on the same file is never a legitimate
// concurrent writer: it is a restart simulation (tests) or a reload.
// It therefore hands over safely — the previous instance is closed
// (flushed, lock released, made inert) before the new one loads from
// disk — instead of two instances diverging and overwriting each other,
// which is what the pre-lock code allowed. Writers in *other*
// processes are still refused by the lock file below.
const liveInstances = new Map();

function canonicalDbKey(dbPath) {
    try {
        return path.join(realpathSync(path.dirname(dbPath)), path.basename(dbPath));
    } catch {
        return dbPath;
    }
}

// Top-level fields that must be plain objects / arrays when present.
// A wrong type means the file is not a database we can trust: it is
// quarantined like a parse error instead of being silently reset,
// because resetting e.g. `users` would wipe balances on the next save.
const OBJECT_FIELDS = [
    'groups', 'users', 'settings', 'subConfigs', 'subBotSpaces', 'clans',
    'transactions', 'gameStats', 'gameDaily', 'manga', 'analytics',
    'tournaments', 'bossRaids', 'bank', '_meta', 'identityAliases', 'identityMerges',
];
const ARRAY_FIELDS = [
    'securityLogs', 'recentTransactions', 'duelHistory',
    'reminders', 'scheduledMessages',
];

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateDatabase(parsed, sourcePath) {
    if (!isPlainObject(parsed)) {
        throw new Error(`[UltraDB] ${sourcePath}: top level is not an object`);
    }
    for (const field of OBJECT_FIELDS) {
        if (parsed[field] !== undefined && parsed[field] !== null && !isPlainObject(parsed[field])) {
            throw new Error(`[UltraDB] ${sourcePath}: field "${field}" must be an object`);
        }
    }
    for (const field of ARRAY_FIELDS) {
        if (parsed[field] !== undefined && parsed[field] !== null && !Array.isArray(parsed[field])) {
            throw new Error(`[UltraDB] ${sourcePath}: field "${field}" must be an array`);
        }
    }
    if (parsed.dev !== undefined && parsed.dev !== null && typeof parsed.dev !== 'boolean') {
        throw new Error(`[UltraDB] ${sourcePath}: field "dev" must be a boolean`);
    }
    const bossRaids = parsed.bossRaids;
    if (bossRaids !== undefined && bossRaids !== null) {
        for (const field of ['active', 'cooldowns']) {
            if (bossRaids[field] !== undefined && bossRaids[field] !== null && !isPlainObject(bossRaids[field])) {
                throw new Error(`[UltraDB] ${sourcePath}: field "bossRaids.${field}" must be an object`);
            }
        }
    }
    const configuredGroups = parsed.settings?.configuredGroups;
    if (configuredGroups !== undefined && configuredGroups !== null && !isPlainObject(configuredGroups)) {
        throw new Error(`[UltraDB] ${sourcePath}: field "settings.configuredGroups" must be an object`);
    }
    if (configuredGroups?.managementGroups !== undefined
        && configuredGroups?.managementGroups !== null
        && !Array.isArray(configuredGroups.managementGroups)) {
        throw new Error(`[UltraDB] ${sourcePath}: field "settings.configuredGroups.managementGroups" must be an array`);
    }
    return parsed;
}

function defaultDatabase() {
    return {
        groups: {},
        users: {},
        settings: {
            configuredGroups: {
                reception: null,
                primary: null,
                characters: null,
                management: null,
                managementGroups: [],
                strictCharactersGroup: false,
                primaryRequireReception: true,
            },
        },
        subConfigs: {},
        subBotSpaces: {},
        clans: {},
        securityLogs: [],
        analytics: {},
        duelHistory: [],
        bossRaids: { active: {}, cooldowns: {} },
        reminders: [],
        scheduledMessages: [],
        tournaments: {},
        dev: false,
        identityAliases: {},
        identityMerges: {},
        _meta: { version: 3, createdAt: Date.now(), updatedAt: Date.now() },
    };
}

// Fill in missing fields only. Present-but-wrong-typed fields were already
// rejected by validateDatabase, so nothing existing is ever reset here.
function normalizeDatabase(parsed) {
    if (!parsed.groups) parsed.groups = {};
    if (!parsed.users) parsed.users = {};
    if (!parsed.settings) parsed.settings = {};
    if (!parsed.subConfigs) parsed.subConfigs = {};
    if (!parsed.subBotSpaces) parsed.subBotSpaces = {};
    if (!parsed.clans) parsed.clans = {};
    if (!parsed.securityLogs) parsed.securityLogs = [];
    if (!parsed.transactions) parsed.transactions = {};
    if (!parsed.recentTransactions) parsed.recentTransactions = [];
    if (!parsed.gameStats) parsed.gameStats = {};
    if (!parsed.gameDaily) parsed.gameDaily = {};
    if (!parsed.manga) parsed.manga = {};
    if (!parsed.identityAliases) parsed.identityAliases = {};
    if (!parsed.identityMerges) parsed.identityMerges = {};
    if (!parsed.analytics) parsed.analytics = {};
    if (!parsed.duelHistory) parsed.duelHistory = [];
    if (!parsed.bossRaids) parsed.bossRaids = { active: {}, cooldowns: {} };
    if (!parsed.bossRaids.active) parsed.bossRaids.active = {};
    if (!parsed.bossRaids.cooldowns) parsed.bossRaids.cooldowns = {};
    if (!parsed.reminders) parsed.reminders = [];
    if (!parsed.scheduledMessages) parsed.scheduledMessages = [];
    if (!parsed.tournaments) parsed.tournaments = {};
    if (!parsed.settings.configuredGroups) {
        parsed.settings.configuredGroups = {
            reception: null,
            primary: null,
            characters: null,
            management: null,
            managementGroups: [],
            strictCharactersGroup: false,
            primaryRequireReception: true,
        };
    }
    if (!parsed.settings.configuredGroups.managementGroups) {
        parsed.settings.configuredGroups.managementGroups = [];
    }
    if (parsed.dev === undefined || parsed.dev === null) parsed.dev = false;
    if (!parsed._meta) parsed._meta = { version: 3, createdAt: Date.now(), updatedAt: Date.now() };
    return parsed;
}

class UltraDB {
    #path;
    #saveTimer = null;
    #dirtySince = null;
    #writeQueue = Promise.resolve();
    #backupTimer = null;
    #saveDelayMs;
    #maxSaveDelayMs;
    #backupIntervalMs;
    #lockPath;
    #markerPath;
    #lockToken = null;
    #exitHandler = null;
    #closed = false;
    #registryKey = null;

    constructor(customPath = null, options = {}) {
        const envPath = process.env.BOT_DB_PATH?.trim();
        this.#path = customPath
            ? path.resolve(customPath)
            : envPath
                ? path.resolve(envPath)
                : path.join(__dirname, '..', 'state', 'database.json');
        this.#saveDelayMs = options.saveDelayMs ?? 1000;
        this.#maxSaveDelayMs = options.maxSaveDelayMs ?? 5000;
        this.#backupIntervalMs = options.backupIntervalMs ?? 10 * 60 * 1000;
        this.#lockPath = `${this.#path}.lock`;
        this.#markerPath = `${this.#path}.corrupt-marker`;

        const dir = path.dirname(this.#path);
        if (!existsSync(dir)) {
            mkdirSync(dir, { recursive: true });
        }
        this.#registryKey = canonicalDbKey(this.#path);
        const previous = liveInstances.get(this.#registryKey);
        if (previous && previous !== this) {
            // Same-process reopen: close the previous instance first so
            // its pending changes are flushed, its lock is released, and
            // it can never write again after the handover.
            console.error(`[UltraDB] Reopening ${this.#path} in the same process; closing the previous instance.`);
            previous.close();
        }

        // One writer per database file. Acquired before loading so two
        // processes can never race the load/quarantine/recovery below.
        this.#acquireLock();
        try {
            const { data, recovered } = this.#load();
            this.data = data;
            if (recovered) {
                // Restore the main file from the backup immediately, so the
                // next boot does not depend on .bak still being there.
                this.#atomicWrite();
                console.error(`[UltraDB] Recovered database from backup: ${this.#path}.bak`);
            }
        } catch (e) {
            this.#releaseLock();
            throw e;
        }
        this.#startAutoBackup();
        liveInstances.set(this.#registryKey, this);
        return this.#createProxy();
    }

    // --- single-process lock -------------------------------------------------
    // The lock file holds { pid, token, startedAt }. A lock whose pid is
    // still alive is never stolen. A lock whose pid is gone (crashed bot)
    // is renamed aside — never deleted — and acquisition retries once.
    #acquireLock() {
        const token = randomUUID();
        for (let attempt = 0; attempt < 2; attempt++) {
            let fd;
            try {
                fd = openSync(this.#lockPath, 'wx');
            } catch (e) {
                if (e?.code !== 'EEXIST') throw e;
                if (attempt === 0 && this.#quarantineStaleLock()) continue;
                throw new Error(
                    `[UltraDB] Database is already in use by another process: ${this.#path} `
                    + `(lock: ${this.#lockPath}). Refusing to start a second writer.`,
                );
            }
            try {
                writeFileSync(fd, JSON.stringify({
                    pid: process.pid, token, startedAt: new Date().toISOString(),
                }));
                fsyncSync(fd);
            } finally {
                closeSync(fd);
            }
            this.#lockToken = token;
            this.#exitHandler = () => {
                try { if (this.#dirtySince !== null) this.flushSync(); } catch { /* best effort on exit */ }
                this.#releaseLock();
            };
            process.once('exit', this.#exitHandler);
            return;
        }
    }

    #quarantineStaleLock() {
        let pid = null;
        try {
            pid = JSON.parse(readFileSync(this.#lockPath, 'utf-8'))?.pid;
        } catch {
            // An unparseable lock may be a live process between creating the
            // file and writing its pid. Only treat it as stale once it is
            // old enough that no writer can still be in that window.
            try {
                if (Date.now() - statSync(this.#lockPath).mtimeMs < 10_000) return false;
            } catch { return false; }
        }
        if (Number.isInteger(pid) && pid > 0) {
            try {
                process.kill(pid, 0);
                return false; // owner alive (EPERM also lands in catch)
            } catch (e) {
                if (e?.code === 'EPERM') return false; // alive, other user
                if (e?.code !== 'ESRCH') return false; // unknown: do not steal
            }
        }
        const aside = `${this.#lockPath}.stale-${this.#timestamp()}`;
        try {
            renameSync(this.#lockPath, aside);
            console.error(`[UltraDB] Moved stale lock aside: ${aside}`);
            return true;
        } catch {
            return false;
        }
    }

    #releaseLock() {
        if (!this.#lockToken) return;
        const token = this.#lockToken;
        this.#lockToken = null;
        if (this.#exitHandler) {
            process.removeListener('exit', this.#exitHandler);
            this.#exitHandler = null;
        }
        try {
            const current = JSON.parse(readFileSync(this.#lockPath, 'utf-8'));
            if (current?.token === token) unlinkSync(this.#lockPath);
        } catch { /* lock already gone or replaced: leave it alone */ }
    }

    close() {
        if (this.#closed) return;
        if (this.#registryKey && liveInstances.get(this.#registryKey) === this) {
            liveInstances.delete(this.#registryKey);
        }
        if (this.#backupTimer) {
            clearInterval(this.#backupTimer);
            this.#backupTimer = null;
        }
        try {
            // Flush before marking closed: flushSync() is inert once
            // closed, so a handed-over instance can never write again.
            this.flushSync();
        } finally {
            this.#closed = true;
            if (this.#saveTimer) {
                clearTimeout(this.#saveTimer);
                this.#saveTimer = null;
            }
            this.#releaseLock();
        }
    }

    // --- loading / recovery --------------------------------------------------
    #timestamp() {
        return `${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
    }

    #plannedQuarantinePath(filePath) {
        return `${filePath}.corrupt-${this.#timestamp()}`;
    }

    #quarantine(filePath, aside = this.#plannedQuarantinePath(filePath)) {
        renameSync(filePath, aside);
        console.error(`[UltraDB] Quarantined unreadable database file: ${aside}`);
        return aside;
    }

    // --- corruption marker ---------------------------------------------------
    // Written (and fsynced) BEFORE any corrupt file is quarantined, and
    // removed only after a successful recovery from .bak. While it exists,
    // startup always refuses: without it, quarantining the only corrupt
    // file would leave "no main, no backup" behind, and the next restart
    // would silently start (and then persist) an empty database.
    #sanitizeReason(message) {
        return String(message || 'unknown error')
            .split(this.#path).join(path.basename(this.#path))
            .split(`${this.#path}.bak`).join(`${path.basename(this.#path)}.bak`);
    }

    #markerError(extra = '') {
        return new Error(
            `[UltraDB] Corruption marker present: ${this.#markerPath}. `
            + `Refusing to start so an empty database cannot overwrite the quarantined data. `
            + `Recover manually: restore a valid ${path.basename(this.#path)} `
            + `(from the quarantined .corrupt-* file, a backup, or another copy), verify it, `
            + `then explicitly delete the marker file and restart. `
            + `Only delete the marker without restoring if starting fresh is intentional `
            + `and the quarantined files are preserved elsewhere.${extra}`,
        );
    }

    #writeMarker(info) {
        const payload = JSON.stringify({
            version: 1,
            createdAt: new Date().toISOString(),
            databaseFile: path.basename(this.#path),
            ...info,
        }, null, 2);
        let fd;
        try {
            fd = openSync(this.#markerPath, 'wx');
            writeFileSync(fd, payload);
            fsyncSync(fd);
            closeSync(fd);
            fd = undefined;
            this.#fsyncDir(path.dirname(this.#markerPath));
        } catch (e) {
            if (fd !== undefined) {
                try { closeSync(fd); } catch { /* ignore */ }
            }
            if (e?.code === 'EEXIST') throw this.#markerError();
            // No marker, no quarantine: the corrupt original stays in place
            // and the next boot retries, so nothing can start empty.
            throw new Error(
                `[UltraDB] Could not write corruption marker ${this.#markerPath} `
                + `(${e?.message || e}); refusing to quarantine or start. `
                + `The unreadable database file was left untouched at ${this.#path}; `
                + `a partial marker may remain and will block restarts until manual `
                + `recovery and explicit marker removal.`,
            );
        }
        console.error(`[UltraDB] Wrote corruption marker: ${this.#markerPath}`);
    }

    // Best effort: the original marker already blocks empty starts, so a
    // failed update must never unblock or mask the underlying failure.
    #updateMarker(info) {
        const tmp = `${this.#markerPath}.tmp-${process.pid}-${randomUUID()}`;
        try {
            let existing = {};
            try {
                existing = JSON.parse(readFileSync(this.#markerPath, 'utf-8'));
            } catch { /* keep defaults below */ }
            const payload = JSON.stringify({
                version: 1,
                createdAt: existing.createdAt || new Date().toISOString(),
                databaseFile: path.basename(this.#path),
                ...existing,
                ...info,
                updatedAt: new Date().toISOString(),
            }, null, 2);
            const fd = openSync(tmp, 'w');
            try {
                writeFileSync(fd, payload);
                fsyncSync(fd);
            } finally {
                closeSync(fd);
            }
            renameSync(tmp, this.#markerPath);
            this.#fsyncDir(path.dirname(this.#markerPath));
        } catch (e) {
            try { unlinkSync(tmp); } catch { /* ignore */ }
            console.error(`[UltraDB] Could not update corruption marker (original marker remains): ${e?.message || e}`);
        }
    }

    #removeMarkerAfterRecovery() {
        try {
            unlinkSync(this.#markerPath);
            this.#fsyncDir(path.dirname(this.#markerPath));
        } catch (e) {
            // Recovered data is already in memory and .bak still exists, so
            // this boot may continue; the leftover marker will block the
            // next boot until the operator verifies the restored main file
            // and deletes the marker explicitly. Never silent.
            console.error(
                `[UltraDB] Recovered from backup but could not remove corruption marker `
                + `${this.#markerPath} (${e?.message || e}). Verify ${this.#path} `
                + `after this boot, then delete the marker manually before restarting.`,
            );
        }
    }

    #readDatabase(filePath) {
        const raw = readFileSync(filePath, 'utf-8');
        if (!raw.trim()) {
            throw new Error(`[UltraDB] ${filePath}: file is empty`);
        }
        return normalizeDatabase(validateDatabase(JSON.parse(raw), filePath));
    }

    #load() {
        const backupPath = `${this.#path}.bak`;
        let mainError = null;
        let quarantined = [];

        // A leftover marker means a previous boot found corruption it could
        // not recover from. Refuse before touching anything, even if a
        // valid main file has since been restored by hand: the operator
        // must verify it and delete the marker explicitly. This is what
        // stops a plain restart from starting (and persisting) empty.
        if (existsSync(this.#markerPath)) {
            throw this.#markerError();
        }

        if (existsSync(this.#path)) {
            try {
                return { data: this.#readDatabase(this.#path), recovered: false };
            } catch (e) {
                mainError = e;
                // Marker first, quarantine second: there is no window in
                // which the corrupt original is gone without a marker.
                const aside = this.#plannedQuarantinePath(this.#path);
                this.#writeMarker({
                    stage: 'main-unreadable',
                    quarantined: [path.basename(aside)],
                    reason: this.#sanitizeReason(mainError?.message || mainError),
                });
                quarantined = [this.#quarantine(this.#path, aside)];
            }
        }

        if (existsSync(backupPath)) {
            try {
                const data = this.#readDatabase(backupPath);
                // Successful recovery clears the marker. If the process
                // dies before the constructor restores the main file, the
                // still-present .bak recovers again on the next boot.
                if (quarantined.length) this.#removeMarkerAfterRecovery();
                return { data, recovered: true };
            } catch (backupError) {
                const aside = this.#plannedQuarantinePath(backupPath);
                if (!quarantined.length) {
                    // Main was missing and only the backup is corrupt:
                    // same marker-before-quarantine rule.
                    this.#writeMarker({
                        stage: 'backup-unreadable',
                        quarantined: [path.basename(aside)],
                        reason: this.#sanitizeReason(backupError?.message || backupError),
                    });
                } else {
                    this.#updateMarker({
                        stage: 'main-and-backup-unreadable',
                        quarantined: [...quarantined.map((p) => path.basename(p)), path.basename(aside)],
                        reason: this.#sanitizeReason(mainError?.message || mainError),
                        backupReason: this.#sanitizeReason(backupError?.message || backupError),
                    });
                }
                this.#quarantine(backupPath, aside);
                throw new Error(
                    `[UltraDB] Database and backup are both unreadable; refusing to start `
                    + `with an empty database. Main: ${mainError?.message || 'missing'}; `
                    + `backup: ${backupError?.message || backupError}. `
                    + `Corrupt files were quarantined next to ${this.#path} and a `
                    + `corruption marker (${this.#markerPath}) blocks empty starts `
                    + `until manual recovery and explicit marker removal.`,
                );
            }
        }

        if (mainError) {
            this.#updateMarker({
                stage: 'main-unreadable-no-backup',
                quarantined: quarantined.map((p) => path.basename(p)),
                reason: this.#sanitizeReason(mainError?.message || mainError),
            });
            throw new Error(
                `[UltraDB] Database is unreadable and no backup exists; refusing to start `
                + `with an empty database. ${mainError?.message || mainError}. `
                + `The corrupt file was quarantined next to ${this.#path} and a `
                + `corruption marker (${this.#markerPath}) blocks empty starts `
                + `until manual recovery and explicit marker removal.`,
            );
        }

        // Neither file nor marker exists: genuinely fresh install.
        return { data: defaultDatabase(), recovered: false };
    }

    // --- saving ---------------------------------------------------------------
    #enqueueSave(fn) {
        this.#writeQueue = this.#writeQueue.then(fn);
        return this.#writeQueue;
    }

    #save() {
        if (this.#closed) return;
        const now = Date.now();
        if (this.#dirtySince === null) this.#dirtySince = now;
        if (this.#saveTimer) clearTimeout(this.#saveTimer);
        // Debounce bursts, but never defer past the max delay: continuous
        // activity must not postpone durability indefinitely.
        const deadline = this.#dirtySince + this.#maxSaveDelayMs;
        const delay = Math.max(0, Math.min(this.#saveDelayMs, deadline - now));
        this.#saveTimer = setTimeout(() => {
            this.#saveTimer = null;
            this.#enqueueSave(() => this.#flush());
        }, delay);
        this.#saveTimer.unref?.();
    }

    #fsyncDir(dir) {
        let fd;
        try {
            fd = openSync(dir, 'r');
            fsyncSync(fd);
        } catch { /* directory fsync unsupported on some platforms */ }
        finally {
            if (fd !== undefined) {
                try { closeSync(fd); } catch { /* ignore */ }
            }
        }
    }

    #atomicWrite() {
        if (this.data._meta) {
            this.data._meta.updatedAt = Date.now();
        }
        const tmp = `${this.#path}.tmp-${process.pid}-${Date.now()}-${randomUUID()}`;
        let fd;
        try {
            fd = openSync(tmp, 'w');
            writeFileSync(fd, JSON.stringify(this.data, null, 2));
            fsyncSync(fd);
            closeSync(fd);
            fd = undefined;
            renameSync(tmp, this.#path);
            this.#fsyncDir(path.dirname(this.#path));
        } catch (e) {
            if (fd !== undefined) {
                try { closeSync(fd); } catch { /* ignore */ }
            }
            try { unlinkSync(tmp); } catch { /* ignore */ }
            throw e;
        }
    }

    #flush() {
        if (this.#closed) return true; // close() already flushed synchronously
        if (this.#saveTimer) {
            clearTimeout(this.#saveTimer);
            this.#saveTimer = null;
        }
        try {
            this.#atomicWrite();
            this.#dirtySince = null;
            return true;
        } catch (e) {
            console.error("[UltraDB] Save failed:", e?.message || e);
            // Stay dirty and retry at the max-delay cadence instead of
            // silently dropping the change.
            if (this.#dirtySince === null) this.#dirtySince = Date.now();
            if (!this.#closed && !this.#saveTimer) {
                this.#saveTimer = setTimeout(() => {
                    this.#saveTimer = null;
                    this.#enqueueSave(() => this.#flush());
                }, this.#maxSaveDelayMs);
                this.#saveTimer.unref?.();
            }
            return false;
        }
    }

    flushSync() {
        // A closed (or handed-over) instance is inert: it must never
        // write its stale in-memory copy over the live instance's file.
        if (this.#closed) return false;
        if (this.#saveTimer) {
            clearTimeout(this.#saveTimer);
            this.#saveTimer = null;
        }
        try {
            this.#atomicWrite();
            this.#dirtySince = null;
            return true;
        } catch (e) {
            console.error("[UltraDB] flushSync failed:", e?.message || e);
            return false;
        }
    }

    #writeBackup(backupPath) {
        // Never overwrite a good backup with a corrupt main file.
        this.#readDatabase(this.#path);
        const tmp = `${backupPath}.tmp-${process.pid}-${randomUUID()}`;
        try {
            copyFileSync(this.#path, tmp);
            const fd = openSync(tmp, 'r+');
            try { fsyncSync(fd); } finally { closeSync(fd); }
            renameSync(tmp, backupPath);
            this.#fsyncDir(path.dirname(backupPath));
        } catch (e) {
            try { unlinkSync(tmp); } catch { /* ignore */ }
            throw e;
        }
    }

    #startAutoBackup() {
        if (!this.#backupIntervalMs || this.#backupIntervalMs <= 0) return;
        // Backup every interval if the main file is present and valid.
        this.#backupTimer = setInterval(() => {
            try {
                if (existsSync(this.#path)) {
                    this.#writeBackup(`${this.#path}.bak`);
                }
            } catch (e) {
                console.error("[UltraDB] Auto-backup skipped:", e?.message || e);
            }
        }, this.#backupIntervalMs);
        this.#backupTimer.unref?.();
    }

    async createBackup() {
        if (this.#closed) return null;
        const backupPath = this.#path + '.bak.' + Date.now();
        try {
            this.flushSync();
            if (existsSync(this.#path)) {
                this.#writeBackup(backupPath);
                return backupPath;
            }
        } catch (e) {
            console.error("[UltraDB] Backup failed:", e?.message || e);
        }
        return null;
    }

    #isValidId(id) {
        return id && typeof id === 'string' && id.includes('@') && !id.includes('@newsletter');
    }
    
    #createProxy() {
        const self = this;
        
        return new Proxy(this.data, {
            get(target, prop) {
                if (prop === 'flushSync') {
                    return () => self.flushSync();
                }
                if (prop === 'close') {
                    return () => self.close();
                }
                if (prop === 'touch') {
                    return () => self.#save();
                }
                if (prop === 'createBackup') {
                    return () => self.createBackup();
                }
                if (prop === 'getGroup') {
                    return (jid) => {
                        if (!jid || !self.#isValidId(jid)) return null;
                        return new Proxy(target.groups[jid] || (target.groups[jid] = {}), {
                            set(obj, key, value) { if (value === false || value === 0 || value == null) delete obj[key]; else obj[key] = value; self.#save(); return true; },
                            deleteProperty(obj, key) { delete obj[key]; self.#save(); return true; },
                        });
                    };
                }
                if (prop === 'setGroup') {
                    return (jid, data = {}) => {
                        if (!jid || !self.#isValidId(jid) || !data || typeof data !== 'object') return null;
                        target.groups[jid] = { ...(target.groups[jid] || {}), ...data, jid };
                        self.#save();
                        return target.groups[jid];
                    };
                }

                if (prop === 'groups' || prop === 'group') {
                    return new Proxy(target.groups, {
                        get(groupTarget, groupId) {
                            if (typeof groupId !== 'string') return groupTarget[groupId];
                            if (!self.#isValidId(groupId)) return undefined;
                            if (!groupTarget[groupId]) {
                                groupTarget[groupId] = {};
                                self.#save();
                            }
                            return new Proxy(groupTarget[groupId], {
                                set(obj, key, val) {
                                    if (val === false || val === 0 || val === undefined || val === null) {
                                        delete obj[key];
                                    } else {
                                        obj[key] = val;
                                    }
                                    if (Object.keys(obj).length === 0) {
                                        delete groupTarget[groupId];
                                    }
                                    self.#save();
                                    return true;
                                },
                                deleteProperty(obj, key) {
                                    delete obj[key];
                                    if (Object.keys(obj).length === 0) {
                                        delete groupTarget[groupId];
                                    }
                                    self.#save();
                                    return true;
                                }
                            });
                        },
                        set(groupTarget, groupId, val) {
                            if (!self.#isValidId(groupId)) return false;
                            if (val && typeof val === 'object' && Object.keys(val).length > 0) {
                                groupTarget[groupId] = val;
                            } else {
                                delete groupTarget[groupId];
                            }
                            self.#save();
                            return true;
                        },
                        deleteProperty(groupTarget, groupId) {
                            delete groupTarget[groupId];
                            self.#save();
                            return true;
                        }
                    });
                }
                
                if (prop === 'users') {
                    return new Proxy(target.users, {
                        get(userTarget, userId) {
                            if (typeof userId !== 'string') return userTarget[userId];
                            if (!self.#isValidId(userId)) return undefined;
                            if (!userTarget[userId]) {
                                userTarget[userId] = {};
                                self.#save();
                            }
                            return new Proxy(userTarget[userId], {
                                set(obj, key, val) {
                                    if (val === false || val === 0 || val === undefined || val === null) {
                                        delete obj[key];
                                    } else {
                                        obj[key] = val;
                                    }
                                    if (Object.keys(obj).length === 0) {
                                        delete userTarget[userId];
                                    }
                                    self.#save();
                                    return true;
                                },
                                deleteProperty(obj, key) {
                                    delete obj[key];
                                    if (Object.keys(obj).length === 0) {
                                        delete userTarget[userId];
                                    }
                                    self.#save();
                                    return true;
                                }
                            });
                        },
                        set(userTarget, userId, val) {
                            if (!self.#isValidId(userId)) return false;
                            if (val && typeof val === 'object' && Object.keys(val).length > 0) {
                                userTarget[userId] = val;
                            } else {
                                delete userTarget[userId];
                            }
                            self.#save();
                            return true;
                        },
                        deleteProperty(userTarget, userId) {
                            delete userTarget[userId];
                            self.#save();
                            return true;
                        }
                    });
                }

                if (prop === 'settings') {
                    if (!target.settings) target.settings = {};
                    return new Proxy(target.settings, {
                        set(obj, key, val) {
                            obj[key] = val;
                            self.#save();
                            return true;
                        },
                        deleteProperty(obj, key) {
                            delete obj[key];
                            self.#save();
                            return true;
                        }
                    });
                }

                if (prop === 'subConfigs') {
                    if (!target.subConfigs) target.subConfigs = {};
                    return new Proxy(target.subConfigs, {
                        get(subTarget, subId) {
                            if (typeof subId !== 'string') return subTarget[subId];
                            if (!subTarget[subId]) {
                                subTarget[subId] = {};
                                self.#save();
                            }
                            return new Proxy(subTarget[subId], {
                                set(obj, key, val) {
                                    obj[key] = val;
                                    self.#save();
                                    return true;
                                },
                                deleteProperty(obj, key) {
                                    delete obj[key];
                                    self.#save();
                                    return true;
                                }
                            });
                        },
                        set(subTarget, subId, val) {
                            subTarget[subId] = val;
                            self.#save();
                            return true;
                        },
                        deleteProperty(subTarget, subId) {
                            delete subTarget[subId];
                            self.#save();
                            return true;
                        }
                    });
                }
                
                if (prop === 'dev') {
                    return target.dev;
                }
                
                return target[prop];
            },
            
            set(target, prop, val) {
                if (prop === 'groups' || prop === 'group' || prop === 'users') {
                    return false;
                }
                target[prop] = val;
                self.#save();
                return true;
            }
        });
    }
}

export default UltraDB;