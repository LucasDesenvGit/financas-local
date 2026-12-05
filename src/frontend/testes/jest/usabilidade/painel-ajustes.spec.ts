import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { Orcamento } from '../../../src/app/core/modelos';
import { abrirPainel, painel } from '../apoio/painel';

const orcamento = (campos: Partial<Orcamento>): Orcamento => ({
  id: 1, categoriaId: 1, categoriaNome: 'Alimentação', categoriaCor: '#999999', ano: 2026, mes: 12, valor: 1000,
  gasto: 500, percentual: 50, gastoEmergencia: 0, situacao: 'ok', ...campos
});

/**
 * #885: ajustes pequenos do Painel. Shneiderman (detalhe sob demanda): o saldo e a dívida dos cartões levam às contas;
 * Nielsen 9: a falha tem "Tentar de novo"; WCAG 1.4.1: o orçamento estourado diz quanto passou, não só pela cor.
 */
describe('Usabilidade: ajustes do Painel (#885)', () => {
  it('"Saldo em contas" e "Dívida total nos cartões" levam a Contas e cartões', async () => {
    const { raiz } = await abrirPainel(painel());
    const link = (texto: string) => [...raiz.querySelectorAll<HTMLAnchorElement>('.kpi a')].find(a => a.textContent!.trim() === texto)!;
    expect(link('ver contas').getAttribute('href')).toBe('/contas');
    expect(link('ver cartões').getAttribute('href')).toBe('/contas');
  });

  it('a falha ao ler o painel tem "Tentar de novo", que busca de novo', async () => {
    let vezes = 0;
    const { raiz, atualizar } = await abrirPainel(painel(), '/painel', {
      painel: () => ++vezes === 1 ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(painel())
    });
    const erro = raiz.querySelector('p.erro')!;
    expect(erro.getAttribute('role')).toBe('alert');
    const botao = [...erro.querySelectorAll('button')].find(b => b.textContent!.trim() === 'Tentar de novo')!;
    botao.click();
    await atualizar();
    expect(vezes).toBe(2);
    expect(raiz.querySelector('p.erro')).toBeNull();
    expect(raiz.querySelector('.kpi-destaque')).not.toBeNull();
  });

  it('o orçamento que passou do limite diz quanto passou; o que não passou, não', async () => {
    const { raiz } = await abrirPainel(painel({ orcamentos: [
      orcamento({ id: 1, categoriaNome: 'Alimentação', gasto: 1200, percentual: 120, situacao: 'estourado' }),
      orcamento({ id: 2, categoriaNome: 'Saúde', gasto: 550, valor: 500, percentual: 110, situacao: 'emergencia' }),
      orcamento({ id: 3, categoriaNome: 'Lazer', gasto: 300, percentual: 30 })
    ] }));
    const linhas = [...raiz.querySelectorAll('.barra-orcamento')].map(l => l.textContent!.replace(/\s+/g, ' '));
    expect(linhas[0]).toContain('passou R$ 200,00');
    expect(linhas[0]).not.toContain('emergências');
    expect(linhas[1]).toContain('passou R$ 50,00, com emergências');
    expect(linhas[2]).not.toContain('passou');
  });
});
