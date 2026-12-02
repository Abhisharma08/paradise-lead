export function validateLead(values) {
  const lead = {
    name: typeof values.name === 'string' ? values.name.trim().replace(/\s+/g, ' ') : '',
    phone: typeof values.phone === 'string' ? values.phone.trim() : '',
    email: typeof values.email === 'string' ? values.email.trim() : '',
  };
  const errors = {};
  if (!lead.name || lead.name.length > 100 || !/\p{L}/u.test(lead.name) || /[\u0000-\u001f\u007f]/.test(lead.name)) errors.name = 'Enter your name (up to 100 characters).';
  if (!/^[6-9][0-9]{9}$/.test(lead.phone)) errors.phone = 'Enter a 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
  if (lead.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) errors.email = 'Enter a valid email address.';
  return { lead, errors, valid: Object.keys(errors).length === 0 };
}
