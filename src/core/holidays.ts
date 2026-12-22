/**
 * Feriados nacionais de data fixa: dias fechados para o atendente.
 * Os móveis (Carnaval, Sexta-feira Santa, Corpus Christi), os estaduais e os municipais não entram.
 */
const FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': 'Ano-Novo',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '09-07': 'Independência',
  '10-12': 'Nossa Senhora Aparecida',
  '11-02': 'Finados',
  '11-15': 'Proclamação da República',
  '11-20': 'Consciência Negra',
  '12-25': 'Natal',
}

/** As datas no formato dd/MM, em ordem, para o atendente e a tela citarem. */
export const HOLIDAY_DATES: string[] = Object.keys(FIXED_HOLIDAYS)
  .sort()
  .map((key) => key.split('-').reverse().join('/'))

/** Nome do feriado de um dia (yyyy-MM-dd, com ou sem hora), se houver. */
export function holidayName(dayKey: string): string | undefined {
  return FIXED_HOLIDAYS[dayKey.slice(5, 10)]
}
