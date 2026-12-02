export function getRules(password) {
  return [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "One uppercase letter", ok: /[A-Z]/.test(password) },
    { label: "One number or special symbol", ok: /[0-9]|[^A-Za-z0-9]/.test(password) },
  ];
}
