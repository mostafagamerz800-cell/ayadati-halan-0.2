// Egypt's NTRA numbering plan lists 10, 11, 12 and 15 as mobile NDCs.
// https://www.itu.int/dms_pub/itu-t/oth/02/02/T020200003E0004PDFE.pdf
export function normalizeEgyptianMobile(value: string): string | null {
  const input = value.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0));
  const mobile = /^(?:0|\+20|0020)(1[0125][0-9]{8})$/.exec(input);
  return mobile ? `+20${mobile[1]}` : null;
}
