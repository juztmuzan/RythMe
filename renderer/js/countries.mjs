// The countries YouTube Music has charts for, asked on 2026-12-31. 'ZZ' is the whole world.
export const CHARTS = 'ID ZZ AR AU AT BE BO BR CA CL CO CR CZ DK DO EC EG SV EE FI FR DE GT HN HK HU IS IN IE IL IT JP KE LU MY MX NL NZ NI NG NO PA PY PE PH PL PT RO RU SA RS SG ZA KR ES SE CH TW TZ TH TR UG UA AE GB US UY VN ZW'.split(' ');
/** [[code, name]] in the language of `locale`, by name, with the whole world first. */
export function chartCountries(locale, world) {
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  return [['ZZ', world], ...CHARTS.filter(c => c !== 'ZZ').map(c => [c, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1], locale))];
}
