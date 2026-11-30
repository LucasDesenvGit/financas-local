import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiService } from '../../../src/app/core/api.service';
import {
  AgendarFerias, Emprego, FeriadoDoAno, FeriadoLocal, JanelaFerias, PeriodoFerias, RecomendacaoFerias, RegimeEmprego, SalvarFeriadoLocal
} from '../../../src/app/core/modelos';
import { AvisosService } from '../../../src/app/core/avisos.service';
import { ConfirmacaoService } from '../../../src/app/compartilhado/ui/confirmacao.service';
import { TrabalhoFeriasComponent } from '../../../src/app/paginas/trabalho/ferias.component';

export const EMPREGO: Emprego = {
  id: 1, empregador: 'Empresa Fictícia Ltda', cnpj: null, admissao: '2024-03-11', saida: null, regime: RegimeEmprego.Clt,
  jornadaMensalHoras: 220, dependentes: 0, contaId: null, contaNome: null, adiantamentoQuinzenal: false, semanaDeTrabalho: 5,
  salarios: [{ id: 1, inicio: '2024-03-01', salarioBruto: 6000 }]
};

export function periodo(campos: Partial<PeriodoFerias> = {}): PeriodoFerias {
  return { inicio: '2025-03-11', fim: '2026-03-10', fimConcessivo: '2027-03-10', completo: true, faltas: 0, diasDireito: 30,
    diasAgendados: 0, diasVendidos: 0, saldo: 30, vencida: false, vencendo: false, agendamentos: [], ...campos };
}

export function feriado(data: string, nome: string, origem: FeriadoDoAno['origem'] = 'nacional'): FeriadoDoAno {
  return { data, nome, origem, id: origem === 'local' ? 9 : null };
}

/** 10 dias de 23/11 a 02/12 (seg a qua), com a folga de antes: 20/11 (sexta, feriado) e o fim de semana. */
export function janela(campos: Partial<JanelaFerias> = {}): JanelaFerias {
  return { inicio: '2026-11-23', fim: '2026-12-02', dias: 10, folgaInicio: '2026-11-20', folgaFim: '2026-12-02', folgaTotal: 13, ganho: 3,
    feriados: [feriado('2026-11-20', 'Consciência Negra')], ...campos };
}

export function recomendacao(dias: number, janelas: JanelaFerias[], campos: Partial<RecomendacaoFerias> = {}): RecomendacaoFerias {
  return { periodoInicio: '2025-03-11', fim: '2026-03-10', fimConcessivo: '2027-03-10', saldo: 30, tamanhos: janelas.length ? [{ dias, janelas }] : [], ...campos };
}

export const LOCAL: FeriadoLocal = { id: 9, data: '2026-12-08', nome: 'Aniversário da cidade', repeteTodoAno: true };

const OUTRA = { inicio: '2026-12-14', fim: '2026-12-23', folgaInicio: '2026-12-12', folgaFim: '2026-12-23', folgaTotal: 12, ganho: 2, feriados: [] };

/**
 * Abre Trabalho › Férias com a API falsa. `janelasPor` devolve as janelas de cada tamanho pedido; o resto guarda o que a tela
 * mandou (buscas das datas, agendamentos, feriados locais gravados e apagados).
 */
export async function abrirFerias(opcoes: {
  janelasPor?: (dias: number) => JanelaFerias[]; periodos?: PeriodoFerias[]; locais?: FeriadoLocal[];
  emprego?: Emprego; falhaAoSalvarLocal?: object; confirma?: boolean; semData?: string[];
} = {}) {
  const periodos = opcoes.periodos ?? [periodo()];
  let locais = opcoes.locais ?? [];
  const janelasPor = opcoes.janelasPor ?? ((dias) => (dias === 30 ? [janela({ dias: 30 })] : [janela(), janela(OUTRA)]));
  const buscas: number[] = [];
  const agendados: AgendarFerias[] = [];
  const criados: SalvarFeriadoLocal[] = [];
  const atualizados: { id: number; corpo: SalvarFeriadoLocal }[] = [];
  const apagados: number[] = [];
  const anosDeFeriados: number[] = [];
  const api = {
    empregos: () => of([opcoes.emprego ?? EMPREGO]),
    ferias: () => of(periodos),
    agendarFerias: (_id: number, a: AgendarFerias) => { agendados.push(a); return of(periodos); },
    recomendacoesFerias: (_id: number, dias: number): Observable<RecomendacaoFerias[]> => {
      buscas.push(dias);
      return of(periodos.filter((p) => p.saldo > 0).map((p) => recomendacao(dias, (opcoes.semData ?? []).includes(p.inicio) ? [] : janelasPor(dias), { periodoInicio: p.inicio, saldo: p.saldo })));
    },
    feriados: (ano: number) => {
      anosDeFeriados.push(ano);
      return of([feriado(`${ano}-11-20`, 'Consciência Negra'), ...locais.filter((l) => l.data.startsWith(`${ano}-`)).map((l) => feriado(l.data, l.nome, 'local'))]);
    },
    feriadosLocais: () => of(locais),
    criarFeriadoLocal: (f: SalvarFeriadoLocal) => {
      criados.push(f);
      if (opcoes.falhaAoSalvarLocal) return throwError(() => opcoes.falhaAoSalvarLocal);
      locais = [...locais, { id: 10, ...f }];
      return of(locais[locais.length - 1]);
    },
    atualizarFeriadoLocal: (id: number, corpo: SalvarFeriadoLocal) => {
      atualizados.push({ id, corpo });
      locais = locais.map((l) => (l.id === id ? { ...l, ...corpo } : l));
      return of(locais.find((l) => l.id === id)!);
    },
    excluirFeriadoLocal: (id: number) => { apagados.push(id); locais = locais.filter((l) => l.id !== id); return of(undefined); },
    simularFerias: () => of(undefined)
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ApiService, useValue: api },
      { provide: ConfirmacaoService, useValue: { confirmar: jest.fn().mockResolvedValue(opcoes.confirma ?? true) } }]
  });
  // O aviso de verdade agenda um timer de segundos, e o whenStable() esperaria por ele.
  const avisos: string[] = [];
  const guardar = (texto: string) => { avisos.push(texto); };
  const servico = TestBed.inject(AvisosService);
  jest.spyOn(servico, 'sucesso').mockImplementation(guardar);
  jest.spyOn(servico, 'info').mockImplementation(guardar);
  jest.spyOn(servico, 'erro').mockImplementation(guardar);
  const fixture = TestBed.createComponent(TrabalhoFeriasComponent);
  const assentar = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  await assentar();
  const raiz = fixture.nativeElement as HTMLElement;
  return { fixture, tela: fixture.componentInstance, raiz, assentar, avisos, buscas, agendados, criados, atualizados, apagados, anosDeFeriados };
}
