const RULES_HEADING = "📜 *قوانين المجموعة:*";

export function formatWelcomeMessage({
    template,
    names,
    groupName,
    rules,
    defaultText,
}) {
    const ruleBlock = rules ? `${RULES_HEADING}\n${rules}` : "";

    if (!template) {
        return ruleBlock ? `${defaultText}\n\n${ruleBlock}` : defaultText;
    }

    const includesRules = template.includes("{rules}");
    let message = template
        .replaceAll("{name}", names || "عضو جديد")
        .replaceAll("{group}", groupName || "المجموعة")
        .replaceAll("{rules}", ruleBlock);

    if (rules && !includesRules) {
        message = `${message}\n\n${ruleBlock}`;
    }

    return message;
}
