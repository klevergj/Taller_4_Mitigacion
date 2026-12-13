// Safe comment normalization: arbitrary script extraction and eval() were removed
// to prevent Cross-Site Scripting (XSS) / arbitrary JavaScript execution.
export function Parse(comment) {
    if (typeof comment !== "string") {
        return "";
    }
    return comment;
}
