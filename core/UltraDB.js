import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, copyFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class UltraDB {
    #path;
    #saveTimer = null;
    #writeQueue = Promise.resolve();
    #backupTimer = null;
    
    constructor(customPath = null) {
        const envPath = process.env.BOT_DB_PATH?.trim();
        this.#path = customPath
            ? path.resolve(customPath)
            : envPath
                ? path.resolve(envPath)
                : path.join(__dirname, '..', 'state', 'database.json');
        
        const dir = path.dirname(this.#path);
        if (!existsSync(dir)) {
            mkdirSync(dir, { recursive: true });
        }
        
        this.data = this.#load();
        this.#startAutoBackup();
        return this.#createProxy();
    }
    
    #load() {
        try {
            if (existsSync(this.#path)) {
                const raw = readFileSync(this.#path, 'utf-8');
                if (raw.trim()) {
                    const parsed = JSON.parse(raw);
                    if (!parsed.groups) parsed.groups = {};
                    if (!parsed.users) parsed.users = {};
                    if (!parsed.settings) parsed.settings = {};
                    if (!parsed.subConfigs) parsed.subConfigs = {};
                    if (!parsed.subBotSpaces || typeof parsed.subBotSpaces !== 'object') parsed.subBotSpaces = {};
                    if (!parsed.clans) parsed.clans = {};
                    if (!Array.isArray(parsed.securityLogs)) parsed.securityLogs = [];
                    if (!parsed.transactions || typeof parsed.transactions !== 'object') parsed.transactions = {};
                    if (!Array.isArray(parsed.recentTransactions)) parsed.recentTransactions = [];
                    if (!parsed.gameStats || typeof parsed.gameStats !== 'object') parsed.gameStats = {};
                    if (!parsed.gameDaily || typeof parsed.gameDaily !== 'object') parsed.gameDaily = {};
                    if (!parsed.manga || typeof parsed.manga !== 'object') parsed.manga = {};
                    if (!parsed.analytics) parsed.analytics = {};
                    if (!Array.isArray(parsed.duelHistory)) parsed.duelHistory = [];
                    if (!parsed.bossRaids || typeof parsed.bossRaids !== 'object') {
                        parsed.bossRaids = { active: {}, cooldowns: {} };
                    }
                    if (!parsed.bossRaids.active || typeof parsed.bossRaids.active !== 'object') {
                        parsed.bossRaids.active = {};
                    }
                    if (!parsed.bossRaids.cooldowns || typeof parsed.bossRaids.cooldowns !== 'object') {
                        parsed.bossRaids.cooldowns = {};
                    }
                    if (!Array.isArray(parsed.reminders)) parsed.reminders = [];
                    if (!Array.isArray(parsed.scheduledMessages)) parsed.scheduledMessages = [];
                    if (!parsed.tournaments || typeof parsed.tournaments !== 'object') parsed.tournaments = {};
                    if (!parsed.settings.configuredGroups || typeof parsed.settings.configuredGroups !== 'object') {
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
                    if (!Array.isArray(parsed.settings.configuredGroups.managementGroups)) {
                        parsed.settings.configuredGroups.managementGroups = [];
                    }
                    if (parsed.dev === undefined) parsed.dev = false;
                    if (!parsed._meta) parsed._meta = { version: 3, createdAt: Date.now(), updatedAt: Date.now() };
                    return parsed;
                }
            }
        } catch (e) {}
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
            _meta: { version: 3, createdAt: Date.now(), updatedAt: Date.now() }
        };
    }
    
    #enqueueSave(fn) {
        this.#writeQueue = this.#writeQueue.then(fn);
        return this.#writeQueue;
    }
    
    #save() {
        if (this.#saveTimer) clearTimeout(this.#saveTimer);
        this.#saveTimer = setTimeout(() => {
            this.#enqueueSave(() => this.#flush());
        }, 1000);
        this.#saveTimer.unref?.();
    }

    #atomicWrite() {
        if (this.data._meta) {
            this.data._meta.updatedAt = Date.now();
        }
        const tmp = `${this.#path}.tmp-${process.pid}-${Date.now()}`;
        writeFileSync(tmp, JSON.stringify(this.data, null, 2));
        renameSync(tmp, this.#path);
    }

    #flush() {
        return new Promise((resolve) => {
            if (this.#saveTimer) {
                clearTimeout(this.#saveTimer);
                this.#saveTimer = null;
            }
            try {
                this.#atomicWrite();
            } catch (e) {
                console.error("[UltraDB] Save failed:", e?.message || e);
            }
            resolve();
        });
    }

    flushSync() {
        if (this.#saveTimer) {
            clearTimeout(this.#saveTimer);
            this.#saveTimer = null;
        }
        try {
            this.#atomicWrite();
        } catch (e) {
            console.error("[UltraDB] flushSync failed:", e?.message || e);
        }
    }
    
    #startAutoBackup() {
        // Backup every 10 minutes if data has changed
        this.#backupTimer = setInterval(() => {
            try {
                const backupPath = this.#path + '.bak';
                if (existsSync(this.#path)) {
                    copyFileSync(this.#path, backupPath);
                }
            } catch {}
        }, 10 * 60 * 1000).unref?.();
    }
    
    async createBackup() {
        const backupPath = this.#path + '.bak.' + Date.now();
        try {
            await this.flushSync();
            if (existsSync(this.#path)) {
                copyFileSync(this.#path, backupPath);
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