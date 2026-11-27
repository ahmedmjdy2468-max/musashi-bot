import fs from 'fs';
import path from 'path';
import { isDeveloper } from '../../core/config.js';

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const findFile = (base, name) => {
    const resolvedBase = path.resolve(base);
    if (!name || name.includes('..') || path.isAbsolute(name)) return null;

    const search = (dir) => {
        if (!fs.existsSync(dir)) return null;

        for (const item of fs.readdirSync(dir)) {
            const fullPath = path.join(dir, item);

            if (fs.statSync(fullPath).isDirectory()) {
                const found = search(fullPath);
                if (found) return found;
            } else if (item === `${name}.js`) {
                const resolvedFull = path.resolve(fullPath);
                const rel = path.relative(resolvedBase, resolvedFull);
                if (!rel.startsWith('..') && !path.isAbsolute(rel) && path.extname(resolvedFull) === '.js') {
                    return resolvedFull;
                }
            }
        }

        return null;
    };

    return search(resolvedBase);
};

const handler = async (m, { conn, bot, text, command }) => {
    try {
        if (!isDeveloper(m.sender)) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الأمر مخصص للمطور الأصلي فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }

        if (!text) return m.reply(
            `_🕸 طريقه الاستخدام_ — *.${command} اسم_الملف*\n> مثال : .${command} menu`
        );

        const base       = bot?.config?.commandsPath || './modules';
        const targetName = text.trim().replace(/\.js$/, '');
        const filePath   = findFile(base, targetName);

        if (!filePath || !fs.existsSync(filePath)) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لم يتم العثور على ملف: ${targetName}.js`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }

        const fileContent  = fs.readFileSync(filePath, 'utf-8');
        const relativePath = path.relative(path.resolve(base), filePath);

        if (typeof conn?.sendAiMessage === "function") {
            return await conn.sendAiMessage(m.chat, [
                {
                    type: 2,
                    text: `📄 مسار الملف : \`${relativePath}\``,
                },
                {
                    type: 5,
                    codeMetadata: {
                        language: 'javascript',
                        code: fileContent
                    },
                }
            ]);
        }

        return await m.reply(`📄 *مسار الملف:* \`${relativePath}\`\n\n\`\`\`js\n${fileContent.slice(0, 3500)}\n\`\`\``);

    } catch (error) {
        console.error("[MUSASHI][plugins/owner/Viewcode.js] exception", error?.stack || error);
        return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

handler.category = 'owner';
handler.usage    = ["كود"];
handler.command  = ["كود"];
handler.owner    = true;
handler.noSub    = true;

export default withPrimaryGuard(handler, "Viewcode");