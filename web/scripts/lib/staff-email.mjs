// Turn a demo staff login (nilachal@obhoy.test) into a sub-address of an address
// the team owns (you+nilachal@gmail.com). Running it again changes nothing.

/** @param {string} staffEmail @param {string} base @returns {string} */
export function mapEmail(staffEmail, base) {
  const email = staffEmail.trim().toLowerCase();
  const [baseLocal, baseDomain] = base.trim().toLowerCase().split('@');
  if (!baseLocal || !baseDomain) throw new Error(`not an email address: ${base}`);
  if (email.endsWith(`@${baseDomain}`) && email.startsWith(`${baseLocal}+`)) return email;
  const tag = email.split('@')[0].replace(/[^a-z0-9-]/g, '');
  return `${baseLocal}+${tag}@${baseDomain}`;
}
