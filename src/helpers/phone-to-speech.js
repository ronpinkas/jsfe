/**
 * A phone number for a reply (owner 2026-11-29: "1-800-440-0544" was hard to follow on a call). On voice, each group in
 * words, groups separated by commas so the speech engine pauses between them: "one, eight hundred, four four zero, zero
 * five four four" / "uno, ochocientos, cuatro cuatro cero, cero cinco cuatro cuatro". A group that is a whole hundred
 * ("800") is said as one ("eight hundred"), as toll-free numbers are said. Written: "1-800-440-0544" for a North American
 * number, otherwise as given. '' when there are no digits. Pure, part of jsfe/helpers.
 */
const DIGITS = {
   en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
   es: ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'],
};
const HUNDREDS = {
   en: (d) => `${DIGITS.en[d]} hundred`,
   es: (d) => ['', 'cien', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'][d],
};

function phoneGroups(raw) {
   const digits = raw.replace(/\D/g, '');
   if (digits.length === 11 && digits.startsWith('1')) {
      return [digits.slice(0, 1), digits.slice(1, 4), digits.slice(4, 7), digits.slice(7)];
   } else if (digits.length === 10 && !raw.trim().startsWith('+')) {
      return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)];
   } else {
      // as written: its own groups ("+52 55 1234 5678"), else runs of up to four digits
      const written = raw.split(/\D+/).filter(Boolean);
      return written.length > 1 ? written : (digits.match(/\d{1,4}/g) || []);
   }
}

export function phoneToSpeech(phone, language = 'en', voice = true) {
   const raw = String(phone ?? '');
   const groups = phoneGroups(raw);
   if (!groups.length) {
      return '';
   } else if (!voice) {
      const digits = raw.replace(/\D/g, '');
      return digits.length === 11 && digits.startsWith('1') ? groups.join('-') : digits.length === 10 && !raw.trim().startsWith('+') ? groups.join('-') : raw.trim();
   } else {
      const lang = language === 'es' ? 'es' : 'en';
      return groups.map((g) => (/^[1-9]00$/.test(g) ? HUNDREDS[lang](Number(g[0])) : g.split('').map((d) => DIGITS[lang][Number(d)]).join(' '))).join(', ');
   }
}
