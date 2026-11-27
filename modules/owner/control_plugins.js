import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import { isDeveloper } from '../../core/config.js';
import { recordSecurityEvent } from '../../core/securityLog.js';

const execAsync = promisify(exec);

async function syntaxOk(filePath) {
    try {
        await execAsync(`node --check "${filePath}"`, { timeout: 15000 });
        return true;
    } catch {
        return false;
    }
}

import { withPrimaryGuard } from "../../core/primaryGuard.js";
function resolveSafePluginPath(baseDir, rawTarget) {
    if (!rawTarget || typeof rawTarget !== 'string') return null;
    const trimmed = rawTarget.trim();
    if (!trimmed) return null;

    // Reject absolute paths and any '..' path traversal segments
    if (path.isAbsolute(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\')) {
        return null;
    }
    const normalizedSegments = trimmed.replace(/\\/g, '/').split('/');
    if (normalizedSegments.some(seg => seg === '..' || seg === '.' || seg === '')) {
        return null;
    }

    // Reject extensions other than .js
    const ext = path.extname(trimmed);
    if (ext && ext !== '.js') {
        return null;
    }

    const withJs = ext === '.js' ? trimmed : `${trimmed}.js`;
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(resolvedBase, withJs);

    const relative = path.relative(resolvedBase, resolvedTarget);
    if (
        !relative ||
        relative.startsWith('..') ||
        path.isAbsolute(relative) ||
        path.extname(resolvedTarget) !== '.js'
    ) {
        return null;
    }

    return { resolvedBase, resolvedTarget, relative };
}

const handler = async (m, { conn, bot, command }) => {
    if (!isDeveloper(m.sender)) {
        recordSecurityEvent({
            chatId: m.chat,
            sender: m.sender,
            type: 'system_command_denied',
            reason: `plugin_${command}`,
            action: 'block',
        });
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الأمر مخصص للمطور الأصلي فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    const base = bot?.config?.commandsPath || './modules';
    const resolvedBase = path.resolve(base);
    const textStr = typeof m.text === 'string' ? m.text.trim() : '';
    const partsInput = textStr.split(/\s+/);
    const target = partsInput.slice(1).join(' ').trim();

    const listFiles = () => {
        const files = [];
        const walk = (dir) => {
            if (!fs.existsSync(dir)) return;
            const items = fs.readdirSync(dir);
            for (const item of items) {
                const p = path.join(dir, item);
                if (fs.statSync(p).isDirectory()) walk(p);
                else if (item.endsWith('.js')) files.push(path.relative(resolvedBase, p).replace(/\.js$/, ''));
            }
        };
        walk(resolvedBase);
        return files.sort();
    };

    const findFile = (name) => {
        if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) return null;
        const cleanName = name.endsWith('.js') ? name : `${name}.js`;
        const search = (dir) => {
            if (!fs.existsSync(dir)) return null;
            const items = fs.readdirSync(dir);
            for (const item of items) {
                const p = path.join(dir, item);
                if (fs.statSync(p).isDirectory()) {
                    const found = search(p);
                    if (found) return found;
                } else if (item === cleanName) {
                    const resolvedFound = path.resolve(p);
                    const rel = path.relative(resolvedBase, resolvedFound);
                    if (!rel.startsWith('..') && !path.isAbsolute(rel) && path.extname(resolvedFound) === '.js') {
                        return resolvedFound;
                    }
                }
            }
            return null;
        };
        return search(resolvedBase);
    };

    if (command === 'اضافه_ملف') {
        if (!target) {
            const files = listFiles();
            let msg = `📁 *الملفات الموجودة* (${files.length})\n\n`;
            if (!files.length) {
                msg += '└─ لا توجد ملفات';
            } else {
                for (let i = 0; i < files.length; i += 20) {
                    const chunk = files.slice(i, i + 20);
                    msg += `┌─ ${i + 1}-${Math.min(i + 20, files.length)}\n`;
                    msg += chunk.map(f => `│ 📄 ${f}`).join('\n') + '\n└────────────────\n\n';
                }
                msg += '```.اضافه_ملف المسار/الاسم\n(مع الرد على الكود)```';
            }
            return m.reply(msg);
        }

        const safePath = resolveSafePluginPath(resolvedBase, target);
        if (!safePath) {
            return m.reply('❌ مسار غير صالح! يُسمح فقط بملفات `.js` داخل مجلد `plugins` ويُمنع استخدام `..` أو المسارات المطلقة.');
        }

        if (!m.quoted) return m.reply('✦ *الرد على الكود اولا* ✦');
        const content = m.quoted.text || m.quoted.msg;
        if (!content) return m.reply('✧ الكود غير موجود ✧');

        const dir = path.dirname(safePath.resolvedTarget);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        const finalTarget = safePath.resolvedTarget;
        const tmpTarget = `${finalTarget}.tmp.js`;
        try {
            fs.writeFileSync(tmpTarget, content);
            if (!(await syntaxOk(tmpTarget))) {
                fs.rmSync(tmpTarget, { force: true });
                recordSecurityEvent({
                    chatId: m.chat,
                    sender: m.sender,
                    type: 'plugin_rejected',
                    reason: safePath.relative,
                    action: 'block',
                });
                return m.reply('❌ الكود فيه خطأ صياغة — رُفض الحفظ (node --check).');
            }
            fs.renameSync(tmpTarget, finalTarget);
        } catch (err) {
            fs.rmSync(tmpTarget, { force: true });
            return m.reply(`❌ فشل حفظ الملف: ${err?.message || err}`);
        }
        recordSecurityEvent({
            chatId: m.chat,
            sender: m.sender,
            type: 'plugin_added',
            reason: safePath.relative,
            action: 'ok',
        });
        return m.reply(`✅ *تم الرفع*\n└─ \`${safePath.relative}\`\n⟳ أعد تشغيل البوت ليُحمَّل الأمر`);
    }

    else if (command === 'حذف_ملف') {
        if (!target) {
            const files = listFiles();
            let msg = `🗑️ *الملفات المتاحة* (${files.length})\n\n`;
            if (!files.length) {
                msg += '└─ لا توجد ملفات';
            } else {
                for (let i = 0; i < files.length; i += 20) {
                    const chunk = files.slice(i, i + 20);
                    msg += `┌─ ${i + 1}-${Math.min(i + 20, files.length)}\n`;
                    msg += chunk.map(f => `│ 📄 ${f}`).join('\n') + '\n└────────────────\n\n';
                }
                msg += '```.حذف_ملف المسار/الاسم```';
            }
            return m.reply(msg);
        }

        const safePath = resolveSafePluginPath(resolvedBase, target);
        if (!safePath) {
            return m.reply('❌ مسار غير صالح! يُسمح فقط بملفات `.js` داخل مجلد `plugins` ويُمنع استخدام `..` أو المسارات المطلقة.');
        }

        let filePath = safePath.resolvedTarget;
        if (!fs.existsSync(filePath) && !target.includes('/') && !target.includes('\\')) {
            filePath = findFile(path.basename(safePath.resolvedTarget));
        }

        if (!filePath || !fs.existsSync(filePath)) {
            return m.reply(`❌ \`${safePath.relative}\`\n└─ غير موجود`);
        }

        const resolvedFile = path.resolve(filePath);
        const relCheck = path.relative(resolvedBase, resolvedFile);
        if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck) || path.extname(resolvedFile) !== '.js') {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ مسار غير صالح!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }

        fs.unlinkSync(resolvedFile);
        recordSecurityEvent({
            chatId: m.chat,
            sender: m.sender,
            type: 'plugin_deleted',
            reason: relCheck,
            action: 'ok',
        });

        const clean = (dir) => {
            const resolvedDir = path.resolve(dir);
            if (resolvedDir === resolvedBase) return;
            const relDir = path.relative(resolvedBase, resolvedDir);
            if (!relDir || relDir.startsWith('..') || path.isAbsolute(relDir)) return;
            if (fs.existsSync(resolvedDir) && fs.readdirSync(resolvedDir).length === 0) {
                fs.rmdirSync(resolvedDir);
                clean(path.dirname(resolvedDir));
            }
        };
        clean(path.dirname(resolvedFile));

        return m.reply(`🗑️ *تم الحذف*\n└─ \`${relCheck}\``);
    }
};

handler.category = 'owner';
handler.usage = ["اضافه_ملف", "حذف_ملف"];
handler.command = ["اضافه_ملف", "حذف_ملف"];
handler.owner = true;
handler.noSub = true;

export default withPrimaryGuard(handler, "control_plugins");