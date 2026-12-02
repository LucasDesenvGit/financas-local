import { FeriadoDoAno, JanelaFerias, OrigemFeriado, PeriodoFerias, SemanaDeTrabalho } from '../../core/modelos';

/**
 * #851 (ADR 0065): as melhores datas de Trabalho › Férias, sem Angular (ADR 0059): o texto de cada janela, a grade do
 * calendário, o que marca cada dia e o teclado da grade. A busca das janelas e a regra da CLT são da API. As datas são
 * 'AAAA-MM-DD', somadas em UTC ao meio-dia para o horário de verão e o fuso não mudarem o dia.
 */

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Cada origem do feriado tem uma letra e um nome: a legenda e o marcador do calendário não dependem só da cor (WCAG 1.4.1). */
export const ORIGENS: { origem: OrigemFeriado; letra: string; nome: string }[] = [
  { origem: 'nacional', letra: 'N', nome: 'feriado nacional' },
  { origem: 'movel', letra: 'M', nome: 'feriado de data móvel (Carnaval, Páscoa…)' },
  { origem: 'local', letra: 'L', nome: 'feriado local, o que você cadastrou' }
];

export function origemDoFeriado(f: FeriadoDoAno): { letra: string; nome: string } {
  return ORIGENS.find((o) => o.origem === f.origem) ?? ORIGENS[0];
}

function data(iso: string): Date { return new Date(`${iso}T12:00:00Z`); }
function aIso(d: Date): string { return d.toISOString().slice(0, 10); }

export function somarDias(iso: string, n: number): string {
  const d = data(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return aIso(d);
}

/** 0 é domingo. */
export function diaDaSemana(iso: string): number { return data(iso).getUTCDay(); }

/** "20/11". */
export function diaMes(iso: string): string { return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`; }

/** "sex 20/11". */
export function diaMesSemana(iso: string): string { return `${DIAS_CURTOS[diaDaSemana(iso)]} ${diaMes(iso)}`; }

/** "20/11/2026". */
export function diaMesAno(iso: string): string { return `${diaMes(iso)}/${iso.slice(0, 4)}`; }

export interface MesAno { ano: number; mes: number; }

export function mesDe(iso: string): MesAno { return { ano: Number(iso.slice(0, 4)), mes: Number(iso.slice(5, 7)) }; }

export function nomeDoMesAno(m: MesAno): string { return `${MESES[m.mes - 1]} de ${m.ano}`; }

export function somarMeses(m: MesAno, n: number): MesAno {
  const total = m.ano * 12 + (m.mes - 1) + n;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

function plural(n: number, um: string, varios: string): string { return n === 1 ? um : varios; }

/**
 * O texto direto da janela (Nielsen 2: a linguagem de quem pede férias): "10 dias de férias → 13 de folga (23/11 a
 * 05/12), emenda o feriado de 20/11 (Consciência Negra)". A faixa de datas é a da folga seguida, e o dia de começar fica
 * na linha de baixo ({@link inicioDaJanela}).
 */
export function textoDaJanela(j: JanelaFerias): string {
  const base = `${j.dias} ${plural(j.dias, 'dia', 'dias')} de férias → ${j.folgaTotal} de folga (${diaMes(j.folgaInicio)} a ${diaMes(j.folgaFim)})`;
  if (!j.feriados.length) return `${base}, emenda o fim de semana`;
  const lista = j.feriados.map((f) => `${diaMes(f.data)} (${f.nome})`);
  const juntos = lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}` : lista[0];
  return `${base}, emenda ${plural(lista.length, 'o feriado', 'os feriados')} de ${juntos}`;
}

/** "Férias de seg 23/11 a qua 02/12": o dia da semana importa, porque as férias só começam em certos dias. */
export function inicioDaJanela(j: JanelaFerias): string {
  return `Férias de ${diaMesSemana(j.inicio)} a ${diaMesSemana(j.fim)}`;
}

/** Os tamanhos que o seletor oferece: de 5 dias (o menor pedaço) até o saldo do período. */
export function tamanhosDoSaldo(saldo: number): number[] {
  return Array.from({ length: Math.max(0, Math.min(saldo, 30) - 4) }, (_, i) => i + 5);
}

/** O tamanho que a tela já traz: o saldo inteiro ("tirar tudo", como o Comparar); trocar é um clique. */
export function tamanhoPadrao(saldo: number): number { return Math.max(5, Math.min(saldo, 30)); }

/** A regra de começar, em uma frase (CLT, art. 134, § 3º): não vale nos 2 dias antes de feriado ou de descanso semanal. */
export function regraDeInicio(semana: SemanaDeTrabalho): string {
  const dias = semana === 6 ? 'de segunda a quinta' : 'de segunda a quarta';
  return `Na semana de ${semana === 6 ? 'segunda a sábado' : 'segunda a sexta'}, as férias só podem começar ${dias}, e não nos 2 dias antes de um feriado (CLT, art. 134, § 3º).`;
}

export interface Intervalo { inicio: string; fim: string; }

/** Os dias das férias já agendadas, de todos os períodos. */
export function intervalosAgendados(periodos: PeriodoFerias[]): Intervalo[] {
  return periodos.flatMap((p) => p.agendamentos.map((a) => ({ inicio: a.inicio, fim: somarDias(a.inicio, a.dias - 1) })));
}

export interface DiaDaGrade { iso: string; numero: number; doMes: boolean; }

/** A grade do mês, de domingo a sábado, com os dias do mês vizinho que completam a primeira e a última semana. */
export function semanasDoMes(m: MesAno): DiaDaGrade[][] {
  const primeiro = `${m.ano}-${String(m.mes).padStart(2, '0')}-01`;
  let iso = somarDias(primeiro, -diaDaSemana(primeiro));
  const semanas: DiaDaGrade[][] = [];
  do {
    const semana: DiaDaGrade[] = [];
    for (let i = 0; i < 7; i++, iso = somarDias(iso, 1)) {
      semana.push({ iso, numero: Number(iso.slice(8, 10)), doMes: mesDe(iso).mes === m.mes });
    }
    semanas.push(semana);
  } while (mesDe(iso).mes === m.mes);
  return semanas;
}

/** O que marca um dia do calendário. `janela` é a escolhida na lista (as férias e a folga que elas emendam). */
export interface MarcasDoDia {
  feriados: FeriadoDoAno[];
  agendado: boolean;
  /** Dia de férias da janela escolhida. */
  ferias: boolean;
  /** Dia de folga colado nas férias da janela escolhida (fim de semana ou feriado). */
  folga: boolean;
}

export function marcasDoDia(iso: string, feriados: FeriadoDoAno[], agendadas: Intervalo[], janela: JanelaFerias | null): MarcasDoDia {
  const ferias = !!janela && iso >= janela.inicio && iso <= janela.fim;
  return {
    feriados: feriados.filter((f) => f.data === iso),
    agendado: agendadas.some((a) => iso >= a.inicio && iso <= a.fim),
    ferias,
    folga: !!janela && !ferias && iso >= janela.folgaInicio && iso <= janela.folgaFim
  };
}

/** O nome acessível do dia: tudo o que as marcas dizem, em texto (WCAG 1.1.1 e 1.4.1). */
export function rotuloDoDia(iso: string, m: MarcasDoDia): string {
  const d = data(iso);
  const partes = [`${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`];
  for (const f of m.feriados) partes.push(`${origemDoFeriado(f).nome}: ${f.nome}`);
  if (m.agendado) partes.push('férias agendadas');
  if (m.ferias) partes.push('férias da opção escolhida');
  if (m.folga) partes.push('folga emendada da opção escolhida');
  return partes.join(', ');
}

/** Os feriados do mês, por data, para a lista de baixo (o calendário sozinho não serve ao toque, que não tem foco nem hover). */
export function feriadosDoMes(lista: FeriadoDoAno[], m: MesAno): FeriadoDoAno[] {
  return lista.filter((f) => mesDe(f.data).ano === m.ano && mesDe(f.data).mes === m.mes).sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * Onde vai o foco com a tecla (padrão grade do WAI-ARIA APG, como o campo de data): setas andam um dia ou uma semana, Home e End
 * vão ao domingo e ao sábado, PageUp e PageDown trocam o mês (com Shift, o ano) no mesmo dia, ou no último do mês.
 * Outra tecla devolve null.
 */
export function focoDepoisDaTecla(iso: string, tecla: string, shift: boolean): string | null {
  switch (tecla) {
    case 'ArrowLeft': return somarDias(iso, -1);
    case 'ArrowRight': return somarDias(iso, 1);
    case 'ArrowUp': return somarDias(iso, -7);
    case 'ArrowDown': return somarDias(iso, 7);
    case 'Home': return somarDias(iso, -diaDaSemana(iso));
    case 'End': return somarDias(iso, 6 - diaDaSemana(iso));
    case 'PageUp':
    case 'PageDown': {
      const alvo = somarMeses(mesDe(iso), (tecla === 'PageUp' ? -1 : 1) * (shift ? 12 : 1));
      const ultimo = new Date(Date.UTC(alvo.ano, alvo.mes, 0)).getUTCDate();
      return `${alvo.ano}-${String(alvo.mes).padStart(2, '0')}-${String(Math.min(Number(iso.slice(8, 10)), ultimo)).padStart(2, '0')}`;
    }
    default: return null;
  }
}
