import { HttpErrorResponse } from '@angular/common/http';
import { RegimeEmprego } from '../../../src/app/core/modelos';
import { formularioDe, formularioVazio, paraSalvar, rotuloSemana } from '../../../src/app/paginas/trabalho/salario';
import { EMPREGO, LOCAL, abrirFerias, janela, periodo } from '../apoio/ferias';

/**
 * #851 (ADR 0065): Trabalho › Férias com as melhores datas, o calendário e os feriados locais. A tela busca (`ApiService`) e
 * os componentes de apresentação mostram e avisam; "Agendar" só preenche o formulário, quem grava é o botão dele.
 */
describe('Regressão: Férias, melhores datas (#851)', () => {
  const botao = (raiz: HTMLElement, texto: string | RegExp) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('button')].find((b) => (typeof texto === 'string' ? b.textContent!.trim().startsWith(texto) : texto.test(b.textContent!)))!;

  describe('a lista', () => {
    it('já vem com o saldo inteiro, pede só esse tamanho e mostra do maior ganho para o menor, a primeira escolhida', async () => {
      const t = await abrirFerias({ janelasPor: () => [janela(), janela({ inicio: '2026-12-14', fim: '2026-12-23', folgaInicio: '2026-12-12', folgaFim: '2026-12-23', folgaTotal: 12, ganho: 2, feriados: [] })] });
      expect(t.buscas).toEqual([30]);
      const itens = [...t.raiz.querySelectorAll<HTMLElement>('.md-lista li')];
      expect(itens).toHaveLength(2);
      expect(itens[0].textContent).toContain('+3 dias de folga');
      expect(itens[0].textContent).toContain('10 dias de férias → 13 de folga (20/11 a 02/12), emenda o feriado de 20/11 (Consciência Negra)');
      expect(itens[0].textContent).toContain('Férias de seg 23/11 a qua 02/12');
      expect(itens[1].textContent).toContain('emenda o fim de semana');
      expect(itens[0].querySelector('.md-opcao')!.getAttribute('aria-pressed')).toBe('true');
      expect(itens[1].querySelector('.md-opcao')!.getAttribute('aria-pressed')).toBe('false');
      expect(t.raiz.querySelector('.md-regra')!.textContent).toContain('de segunda a quarta');
    });

    it('trocar o tamanho pede de novo só aquele tamanho; escolher outra opção leva o calendário ao mês dela', async () => {
      const t = await abrirFerias();
      const select = t.raiz.querySelector<HTMLSelectElement>('select[name="tamanho-datas"]')!;
      expect(select.options).toHaveLength(26);
      select.value = select.options[Array.from(select.options).findIndex((o) => o.textContent!.trim() === '14 dias')].value;
      select.dispatchEvent(new Event('change'));
      await t.assentar();
      expect(t.buscas).toEqual([30, 14]);
      expect(t.raiz.querySelector('.md-resumo')!.textContent).toContain('para 14 dias');
      botao(t.raiz, /\+2 dias/).click();
      await t.assentar();
      expect(t.raiz.querySelector('.cal-topo strong')!.textContent).toBe('dezembro de 2026');
      expect(t.raiz.querySelectorAll('.cal-dia.ferias')).toHaveLength(10);
    });

    it('sem janela para o tamanho, explica em vez de mostrar lista vazia', async () => {
      const t = await abrirFerias({ janelasPor: () => [] });
      expect(t.raiz.querySelector('.md-lista')).toBeNull();
      expect(t.raiz.querySelector('app-ferias-melhores-datas .vazio')!.textContent).toContain('Sem sugestão para 30 dias');
    });

    it('o período vencido não tem data para sugerir: a lista começa no primeiro que tem, e quem escolhe o vencido vê o motivo', async () => {
      const vencido = periodo({ inicio: '2024-03-11', fim: '2025-03-10', fimConcessivo: '2026-03-10', vencida: true });
      const t = await abrirFerias({ periodos: [vencido, periodo()], semData: ['2024-03-11'] });
      expect(t.raiz.querySelectorAll('.md-lista li')).toHaveLength(1);
      const periodoSelect = t.raiz.querySelector<HTMLSelectElement>('select[name="periodo-datas"]')!;
      expect(periodoSelect.selectedIndex).toBe(1);
      periodoSelect.value = periodoSelect.options[0].value;
      periodoSelect.dispatchEvent(new Event('change'));
      await t.assentar();
      expect(t.raiz.querySelector('.md-lista')).toBeNull();
      expect(t.raiz.querySelector('app-ferias-melhores-datas .vazio')!.textContent).toContain('O prazo para tirar as férias deste período já passou (até 10/03/2026)');
    });

    it('com mais de um período com saldo, o seletor de período aparece e traz o tamanho do saldo dele', async () => {
      const t = await abrirFerias({ periodos: [periodo({ inicio: '2024-03-11', fim: '2025-03-10', saldo: 18 }), periodo()] });
      expect(t.buscas).toEqual([18]);
      const periodoSelect = t.raiz.querySelector<HTMLSelectElement>('select[name="periodo-datas"]')!;
      expect(periodoSelect.options).toHaveLength(2);
      periodoSelect.value = periodoSelect.options[1].value;
      periodoSelect.dispatchEvent(new Event('change'));
      await t.assentar();
      expect(t.buscas).toEqual([18, 30]);
    });
  });

  describe('"Agendar"', () => {
    it('preenche o formulário de agendamento, leva o foco até ele e não grava nada', async () => {
      const t = await abrirFerias({ periodos: [periodo({ inicio: '2024-03-11', fim: '2025-03-10', saldo: 0 }), periodo()] });
      const antes = t.raiz.querySelector<HTMLInputElement>('input[name="vendidos"]')!;
      antes.value = '5';
      antes.dispatchEvent(new Event('input'));
      await t.assentar(); // a pessoa digita e a tela é desenhada, antes de clicar
      expect(t.tela.vendidos).toBe(5);
      botao(t.raiz, /Agendar\s+30 dias a partir de 23\/11\/2026/).click();
      await t.assentar();
      expect(t.agendados).toEqual([]);
      expect(t.avisos).toEqual(['Formulário preenchido: 30 dias a partir de 23/11/2026. Confira e clique em Agendar.']);
      expect(t.tela.periodoInicio).toBe('2025-03-11');
      expect(t.tela.inicio).toBe('2026-11-23');
      expect(t.tela.dias).toBe(30);
      expect(t.tela.vendidos).toBe(0);
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="dias"]')!.value).toBe('30');
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="vendidos"]')!.value).toBe('0');
      expect(t.raiz.querySelector<HTMLInputElement>('app-campo-data[name="inicio"] input')!.value).toBe('23/11/2026');
      expect(document.activeElement).toBe(t.raiz.querySelector('#titulo-agendar'));
    });

    it('depois de preencher, o botão do formulário é que agenda', async () => {
      const t = await abrirFerias();
      botao(t.raiz, /Agendar\s+30 dias/).click();
      await t.assentar();
      botao(t.raiz.querySelector<HTMLElement>('form.formulario')!, 'Agendar').click();
      await t.assentar();
      expect(t.agendados).toEqual([{ periodoInicio: '2025-03-11', inicio: '2026-11-23', dias: 30, diasVendidos: 0, adiantarDecimo: false }]);
    });
  });

  describe('feriados locais', () => {
    const digitar = async (t: Awaited<ReturnType<typeof abrirFerias>>, seletor: string, valor: string) => {
      const campo = t.raiz.querySelector<HTMLInputElement>(seletor)!;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      campo.dispatchEvent(new Event('blur'));
      await t.assentar();
    };
    const formulario = (t: Awaited<ReturnType<typeof abrirFerias>>) => t.raiz.querySelector<HTMLElement>('app-ferias-feriados-locais form')!;

    it('cadastra com data, nome e "todo ano" (que já vem marcado), e a lista e o calendário buscam de novo', async () => {
      const t = await abrirFerias();
      expect(t.raiz.querySelector('app-ferias-feriados-locais')!.textContent).toContain('Nenhum feriado local cadastrado');
      await digitar(t, 'app-ferias-feriados-locais app-campo-data input', '08122026');
      await digitar(t, 'input[name="nome-feriado"]', '  Aniversário da cidade ');
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="repete-feriado"]')!.checked).toBe(true);
      const buscasAntes = t.buscas.length;
      botao(formulario(t), 'Adicionar o feriado').click();
      await t.assentar();
      expect(t.criados).toEqual([{ data: '2026-12-08', nome: 'Aniversário da cidade', repeteTodoAno: true }]);
      expect(t.raiz.querySelector('.fl-lista')!.textContent).toContain('08/12/2026');
      expect(t.raiz.querySelector('.fl-lista')!.textContent).toContain('Aniversário da cidade');
      expect(t.raiz.querySelector('.fl-lista')!.textContent).toContain('todo ano');
      expect(t.buscas.length).toBe(buscasAntes + 1); // as melhores datas mudam com o feriado novo
      expect(t.anosDeFeriados.filter((a) => a === 2026).length).toBe(2); // o calendário também
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="nome-feriado"]')!.value).toBe(''); // o formulário volta ao vazio
    });

    it('o 400 da API aparece em texto no formulário, e nada é recarregado', async () => {
      const falha = new HttpErrorResponse({ status: 400, error: { mensagem: 'Esse feriado já está cadastrado.' } });
      const t = await abrirFerias({ locais: [LOCAL], falhaAoSalvarLocal: falha });
      await digitar(t, 'app-ferias-feriados-locais app-campo-data input', '08122026');
      await digitar(t, 'input[name="nome-feriado"]', 'Aniversário da cidade');
      botao(formulario(t), 'Adicionar o feriado').click();
      await t.assentar();
      expect(t.raiz.querySelector('app-ferias-feriados-locais [role="alert"]')!.textContent).toContain('Esse feriado já está cadastrado.');
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="nome-feriado"]')!.value).toBe('Aniversário da cidade');
    });

    it('editar traz o feriado para o formulário e grava no mesmo id; Cancelar descarta', async () => {
      const t = await abrirFerias({ locais: [LOCAL] });
      botao(t.raiz, /^Editar\s+o feriado/).click();
      await t.assentar();
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="nome-feriado"]')!.value).toBe('Aniversário da cidade');
      expect(t.raiz.querySelector<HTMLInputElement>('app-ferias-feriados-locais app-campo-data input')!.value).toBe('08/12/2026');
      await digitar(t, 'input[name="nome-feriado"]', 'Dia da cidade');
      await digitar(t, 'app-ferias-feriados-locais app-campo-data input', '09122026');
      const repete = t.raiz.querySelector<HTMLInputElement>('input[name="repete-feriado"]')!;
      repete.click();
      await t.assentar();
      botao(formulario(t), 'Salvar o feriado').click();
      await t.assentar();
      expect(t.atualizados).toEqual([{ id: 9, corpo: { data: '2026-12-09', nome: 'Dia da cidade', repeteTodoAno: false } }]);
      expect(t.raiz.querySelector('.fl-lista')!.textContent).toContain('só neste ano');

      botao(t.raiz, /^Editar\s+o feriado/).click();
      await t.assentar();
      botao(formulario(t), 'Cancelar').click();
      await t.assentar();
      expect(t.raiz.querySelector<HTMLInputElement>('input[name="nome-feriado"]')!.value).toBe('');
      expect(t.atualizados).toHaveLength(1);
    });

    it('apagar pergunta antes, pelo modal do site: recusado, não chama a API', async () => {
      const recusou = await abrirFerias({ locais: [LOCAL], confirma: false });
      botao(recusou.raiz, /^Apagar\s+o feriado/).click();
      await recusou.assentar();
      expect(recusou.apagados).toEqual([]);
    });

    it('apagar confirmado chama a API e a lista esvazia', async () => {
      const t = await abrirFerias({ locais: [LOCAL], confirma: true });
      botao(t.raiz, /^Apagar\s+o feriado/).click();
      await t.assentar();
      expect(t.apagados).toEqual([9]);
      expect(t.raiz.querySelector('app-ferias-feriados-locais')!.textContent).toContain('Nenhum feriado local cadastrado');
    });
  });

  describe('semana de trabalho no formulário do emprego', () => {
    it('vem do emprego, volta no corpo e o padrão do cadastro é segunda a sexta', () => {
      expect(formularioVazio().semanaDeTrabalho).toBe(5);
      expect(paraSalvar({ ...formularioVazio(), empregador: 'X', admissao: '2026-01-05' }, true).semanaDeTrabalho).toBe(5);
      const seis = { ...EMPREGO, semanaDeTrabalho: 6 as const, regime: RegimeEmprego.Clt };
      const edicao = formularioDe(seis);
      expect(edicao.semanaDeTrabalho).toBe(6);
      expect(paraSalvar(edicao, false).semanaDeTrabalho).toBe(6);
      expect(paraSalvar({ ...edicao, semanaDeTrabalho: 5 }, false).semanaDeTrabalho).toBe(5);
    });
    it('o select entrega número como texto: o corpo continua 5 ou 6', () => {
      expect(paraSalvar({ ...formularioVazio(), semanaDeTrabalho: '6' as unknown as 6 }, false).semanaDeTrabalho).toBe(6);
    });
    it('em palavras', () => {
      expect(rotuloSemana(5)).toBe('Segunda a sexta');
      expect(rotuloSemana(6)).toBe('Segunda a sábado');
    });
    it('a frase da regra de começar acompanha a semana do emprego', async () => {
      const t = await abrirFerias({ emprego: { ...EMPREGO, semanaDeTrabalho: 6 } });
      expect(t.raiz.querySelector('.md-regra')!.textContent).toContain('de segunda a quinta');
    });
  });
});
