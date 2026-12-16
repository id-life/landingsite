const EMAIL_PATTERN = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

/**
 * The newsletter email field's two rules and their messages (they were react-hook-form's `required` and `pattern`),
 * for the forms that keep their state by hand: FooterContactForm and SubscribeStrip (PERF-10, PERF-09).
 */
export function validateEmail(value: string) {
  if (!value) return 'Please fill in this field';
  if (!EMAIL_PATTERN.test(value)) return 'Please enter email address';
  return null;
}
