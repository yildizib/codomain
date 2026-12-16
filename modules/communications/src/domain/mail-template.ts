const placeholder = /\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g;
const htmlEntities = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"],
]);

export function renderMailTemplate(
  template: unknown,
  values: Readonly<Record<string, string>>,
) {
  if (
    !template ||
    typeof template !== "object" ||
    !("subject" in template) ||
    typeof template.subject !== "string" ||
    !template.subject.trim() ||
    !("text" in template) ||
    typeof template.text !== "string" ||
    !template.text.trim() ||
    !("html" in template) ||
    typeof template.html !== "string" ||
    !template.html.trim()
  ) {
    throw new Error("Invalid email template.");
  }
  function render(source: string, format: "subject" | "text" | "html") {
    const used = new Set<string>();
    if (/\{\{|\}\}/.test(source.replace(placeholder, ""))) {
      throw new Error("Malformed email template placeholder.");
    }
    const result = source.replace(placeholder, (_, key: string) => {
      if (!Object.hasOwn(values, key)) {
        throw new Error(`Unknown email template placeholder: ${key}`);
      }
      used.add(key);
      const value = values[key]!;
      return format === "html"
        ? value.replace(/[&<>"']/g, (character) => htmlEntities.get(character)!)
        : value;
    });
    if (
      format !== "subject" &&
      Object.keys(values).some((key) => !used.has(key))
    ) {
      throw new Error("Missing required placeholder in email template body.");
    }
    if (format === "subject" && /[\r\n]/.test(result)) {
      throw new Error("Invalid email template subject.");
    }
    return result;
  }
  return {
    subject: render(template.subject, "subject"),
    text: render(template.text, "text"),
    html: render(template.html, "html"),
  };
}
