/** Paket 26 · NIS opsional per lembaga. app_settings WAJIB_NIS = 'true' → santri baru wajib punya NIS (juga dijaga database). */
export const KUNCI_WAJIB_NIS = 'WAJIB_NIS';

export const nisWajib = (appSettings?: { key: string; value?: string | null }[] | null): boolean =>
  (appSettings || []).some((s) => s.key === KUNCI_WAJIB_NIS && String(s.value).trim().toLowerCase() === 'true');

/** Tanda santri untuk tampilan: NIS bila ada, selain itu ID. */
export const tandaSantri = (s: { id: number | string; kode?: string | null }): string => (s.kode ? `NIS ${s.kode}` : `ID ${s.id}`);
