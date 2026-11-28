import {
  DEVELOPER,
  CURRENT_INSTANCE_OWNER,
  BOT,
  OFFICIAL_CHANNEL,
  IDENTITY,
} from "./theme.js";

export { DEVELOPER, CURRENT_INSTANCE_OWNER, BOT, OFFICIAL_CHANNEL, IDENTITY };

function normalizePhoneNumber(value, key, required = true) {
  if (typeof value !== "string" || !value.trim()) {
    if (!required) return null;
    throw new Error(`${key} is required. Set it in your .env file.`);
  }

  const formatted = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(formatted)) {
    throw new Error(`${key} must contain only digits and phone-number separators.`);
  }

  const digits = formatted.replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(digits)) {
    throw new Error(`${key} must be an international number with 8 to 15 digits.`);
  }

  return digits;
}

/**
 * Extracts normalized JID and phone digits from a WhatsApp user/session object or JID string
 */
export function normalizeJid(jidOrPhone) {
  if (!jidOrPhone || typeof jidOrPhone !== "string") return null;
  if (jidOrPhone.endsWith("@lid")) {
    return {
      phone: jidOrPhone.split("@")[0],
      jid: jidOrPhone,
      lid: jidOrPhone,
    };
  }
  const raw = jidOrPhone.trim().split(":")[0].split("@")[0].replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(raw)) return null;
  return {
    phone: raw,
    jid: `${raw}@s.whatsapp.net`,
  };
}

export function getBotSettings(env = process.env) {
  const botPhoneNumber = normalizePhoneNumber(
    env.BOT_PHONE_NUMBER !== undefined ? env.BOT_PHONE_NUMBER : BOT.phone,
    "BOT_PHONE_NUMBER",
    true
  );

  const isCustomBotInstance = botPhoneNumber !== BOT.phone;
  const hasExplicitOwner = typeof env.OWNER_PHONE_NUMBER === "string" && env.OWNER_PHONE_NUMBER.trim() !== "";
  const ownerPhoneNumber = hasExplicitOwner
    ? normalizePhoneNumber(env.OWNER_PHONE_NUMBER, "OWNER_PHONE_NUMBER", true)
    : isCustomBotInstance
      ? botPhoneNumber
      : CURRENT_INSTANCE_OWNER.phone;

  const isDefaultCurrentOwner = ownerPhoneNumber === CURRENT_INSTANCE_OWNER.phone;
  const ownerName = env.OWNER_NAME?.trim() || (isDefaultCurrentOwner ? CURRENT_INSTANCE_OWNER.name : "Bot Owner");
  const ownerLid = env.OWNER_LID?.trim() || (isDefaultCurrentOwner ? CURRENT_INSTANCE_OWNER.lid : null);
  const botName = env.BOT_NAME?.trim() || IDENTITY.botName;

  return {
    botPhoneNumber,
    ownerPhoneNumber,
    ownerJid: `${ownerPhoneNumber}@s.whatsapp.net`,
    ownerLid,
    ownerName,
    ownerWhatsAppUrl: `https://wa.me/${ownerPhoneNumber}`,
    botName,
    channelName: env.BOT_CHANNEL_NAME?.trim() || OFFICIAL_CHANNEL.name,
    channelInviteUrl: env.BOT_CHANNEL_URL?.trim() || OFFICIAL_CHANNEL.inviteUrl,
    channelJid: env.BOT_CHANNEL_ID?.trim() || OFFICIAL_CHANNEL.jid,
    legacyPluginsPath: env.LEGACY_PLUGINS_PATH?.trim() || "./plugins_legacy",
    developer: DEVELOPER,
    officialChannel: OFFICIAL_CHANNEL,
  };
}

/**
 * Resolves the active instance owner for either the main bot or a sub-bot instance.
 * Guarantees that:
 * 1. The MUSASHI developer identity is ALWAYS preserved in metadata and NEVER automatically granted owner access on other people's instances.
 * 2. Instance owner is locked to the persisted/linked account JID/LID and cannot be hijacked by another user.
 */
export function resolveInstanceOwner({ bot, conn, db = global.db } = {}) {
  const isSub = Boolean(bot?.isSubBot);
  const subId = bot?.subId || bot?.id || (conn?.user?.id ? normalizeJid(conn.user.id)?.phone : null);

  if (isSub && subId) {
    const subCfg = db?.subConfigs?.[subId] || db?.subConfigs?.[bot?.id] || {};
    const linked = normalizeJid(subCfg.ownerJid || bot?.ownerJid || conn?.user?.id || subId);
    const ownerName = subCfg.ownerName || bot?.ownerName || conn?.user?.name || "مالك النسخة الفرعية";
    return {
      isSubBot: true,
      instanceId: subId,
      ownerPhone: linked?.phone || subId,
      ownerJid: linked?.jid || `${subId}@s.whatsapp.net`,
      ownerLid: subCfg.ownerLid || null,
      ownerName,
      developer: DEVELOPER,
      developerName: DEVELOPER.name,
      developerDisplayName: DEVELOPER.displayName,
      developerPhone: DEVELOPER.phone,
      developerJid: DEVELOPER.jid,
      developerLid: DEVELOPER.lid,
      officialChannel: OFFICIAL_CHANNEL,
      signature: IDENTITY.signature,
      botName: IDENTITY.botName,
    };
  }

  // Main Bot Instance
  const savedSettings = db?.settings || {};
  const configOwner = bot?.config?.owners?.[0];
  const linkedSession = normalizeJid(
    savedSettings.ownerJid || configOwner?.jid || conn?.user?.id || CURRENT_INSTANCE_OWNER.jid
  );

  const ownerLid =
    savedSettings.ownerLid ||
    configOwner?.lid ||
    (linkedSession?.phone === CURRENT_INSTANCE_OWNER.phone ? CURRENT_INSTANCE_OWNER.lid : null);

  const ownerName =
    savedSettings.ownerName ||
    configOwner?.name ||
    conn?.user?.name ||
    CURRENT_INSTANCE_OWNER.name;

  return {
    isSubBot: false,
    instanceId: "main",
    ownerPhone: linkedSession?.phone || CURRENT_INSTANCE_OWNER.phone,
    ownerJid: linkedSession?.jid || CURRENT_INSTANCE_OWNER.jid,
    ownerLid,
    ownerName,
    developer: DEVELOPER,
    developerName: DEVELOPER.name,
    developerDisplayName: DEVELOPER.displayName,
    developerPhone: DEVELOPER.phone,
    developerJid: DEVELOPER.jid,
    developerLid: DEVELOPER.lid,
    officialChannel: OFFICIAL_CHANNEL,
    signature: IDENTITY.signature,
    botName: IDENTITY.botName,
  };
}

/**
 * Binds and persists the instance owner upon initial connection or sub-bot installation.
 * Once bound, no other user can overwrite ownership via commands.
 */
export function bindInstanceOwnerOnReady({
  sock,
  bot,
  isSubBot = false,
  subId = null,
  installerJid = null,
  installerLid = null,
  installerName = null,
  db = global.db,
} = {}) {
  if (!db) return null;

  if (isSubBot) {
    const key = subId || normalizeJid(sock?.user?.id)?.phone;
    if (!key) return null;

    const existing = db.subConfigs?.[key] || {};
    // Do not allow hijacking if ownerJid is already locked
    if (existing.ownerJid) {
      if (!existing.ownerName && sock?.user?.name) {
        db.subConfigs[key] = { ...existing, ownerName: sock.user.name };
      }
      return db.subConfigs[key];
    }

    const verified = normalizeJid(installerJid || sock?.user?.id || key);
    if (!verified) return null;

    const name = installerName || sock?.user?.name || `User ${verified.phone.slice(-4)}`;
    const record = {
      ownerJid: verified.jid,
      ownerPhone: verified.phone,
      ownerLid: installerLid || sock?.user?.lid || null,
      ownerName: name,
      installedAt: Date.now(),
      mode: "public",
      permissionMode: "limited",
      admins: [],
    };
    db.subConfigs[key] = record;
    return record;
  }

  // Main Bot binding
  if (!db.settings) db.settings = {};
  const settings = db.settings;
  if (settings.ownerJid && settings.ownerLocked) {
    if (!settings.customOwnerName && sock?.user?.name && settings.ownerName === "Bot Owner") {
      db.settings.ownerName = sock.user.name;
    }
    return db.settings;
  }

  const configOwner = bot?.config?.owners?.[0];
  const sessionUser = normalizeJid(configOwner?.jid || sock?.user?.id || CURRENT_INSTANCE_OWNER.jid);
  if (!sessionUser) return null;

  const isCurrentDefault = sessionUser.phone === CURRENT_INSTANCE_OWNER.phone;
  const detectedName =
    (settings.ownerName && settings.ownerName !== "Bot Owner" ? settings.ownerName : null) ||
    (configOwner?.name && configOwner?.name !== "Bot Owner" ? configOwner.name : null) ||
    sock?.user?.name ||
    (isCurrentDefault ? CURRENT_INSTANCE_OWNER.name : "مالك البوت");

  const detectedLid =
    settings.ownerLid ||
    configOwner?.lid ||
    sock?.user?.lid ||
    (isCurrentDefault ? CURRENT_INSTANCE_OWNER.lid : null);

  db.settings.ownerJid = sessionUser.jid;
  db.settings.ownerPhone = sessionUser.phone;
  if (detectedLid) db.settings.ownerLid = detectedLid;
  db.settings.ownerName = detectedName;
  db.settings.ownerLocked = true;
  db.settings.installedAt = db.settings.installedAt || Date.now();

  if (bot?.config?.owners) {
    const alreadyInOwners = bot.config.owners.some(o => normalizeJid(o.jid)?.jid === sessionUser.jid);
    if (!alreadyInOwners) {
      bot.config.owners.unshift({
        name: detectedName,
        jid: sessionUser.jid,
        ...(detectedLid ? { lid: detectedLid } : {}),
      });
    } else {
      bot.config.owners[0].name = detectedName;
      if (detectedLid) bot.config.owners[0].lid = detectedLid;
    }
  }

  return db.settings;
}

/**
 * Checks whether a sender JID or LID is strictly the MUSASHI developer identity.
 * Never relies on m.isOwner because instance owners and sub-bot owners also get m.isOwner = true.
 */
export function isDeveloper(sender) {
  if (!sender || typeof sender !== "string") return false;
  const trimmed = sender.trim();
  if (!trimmed) return false;

  if (DEVELOPER.lid && trimmed === DEVELOPER.lid) {
    return true;
  }

  const normalized = normalizeJid(trimmed);
  if (!normalized) return false;

  if (DEVELOPER.lid && normalized.lid === DEVELOPER.lid) {
    return true;
  }

  const devNormalized = normalizeJid(DEVELOPER.jid);
  return Boolean(devNormalized && normalized.jid === devNormalized.jid);
}

/**
 * Checks whether a sender JID or LID is the verified owner or authorized admin of the current bot instance
 */
export function isInstanceOwner(senderJidOrLid, { bot, conn, db = global.db } = {}) {
  if (!senderJidOrLid || typeof senderJidOrLid !== "string") return false;

  const instance = resolveInstanceOwner({ bot, conn, db });

  // Direct LID match with instance owner
  if (instance.ownerLid && senderJidOrLid === instance.ownerLid) {
    return true;
  }

  const normalizedSender = normalizeJid(senderJidOrLid);
  if (!normalizedSender) return false;

  if (instance.ownerJid && normalizeJid(instance.ownerJid)?.jid === normalizedSender.jid) {
    return true;
  }

  if (instance.isSubBot) {
    const subCfg = db?.subConfigs?.[instance.instanceId] || {};
    if (subCfg.ownerLid && senderJidOrLid === subCfg.ownerLid) return true;
    const subAdmins = Array.isArray(subCfg.admins) ? subCfg.admins : [];
    return subAdmins.some(a => a === senderJidOrLid || normalizeJid(a)?.jid === normalizedSender.jid);
  }

  // Check main bot configured owners & persisted co-owners
  const configOwners = Array.isArray(bot?.config?.owners) ? bot.config.owners : [];
  if (
    configOwners.some(
      o =>
        normalizeJid(o.jid)?.jid === normalizedSender.jid ||
        (o.lid && o.lid === senderJidOrLid)
    )
  ) {
    return true;
  }

  const extraOwners = Array.isArray(db?.settings?.owners) ? db.settings.owners : [];
  return extraOwners.some(
    o =>
      normalizeJid(o.jid || o)?.jid === normalizedSender.jid ||
      (o.lid && o.lid === senderJidOrLid)
  );
}

/**
 * Strict main-bot owner check: true only for the owner of the PRIMARY instance.
 * Sub-bot owners pass isInstanceOwner for their own instance but must never
 * reach system-level commands (shell, eval, restart, ...).
 */
export function isPrimaryBotOwner(senderJidOrLid, opts = {}) {
  const instance = resolveInstanceOwner({ bot: opts.bot, conn: opts.conn, db: opts.db });
  if (instance?.isSubBot) return false;
  return isInstanceOwner(senderJidOrLid, opts);
}
