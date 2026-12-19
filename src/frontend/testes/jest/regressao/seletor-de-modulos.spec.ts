import { TestBed } from '@angular/core/testing';
import { Modulo } from '../../../src/app/core/modelos';
import { ModulosService } from '../../../src/app/core/modulos.service';
import { AREAS, MENU, areaDaUrl, ehGrupo, inicioDaArea, telasDoMenu } from '../../../src/app/layout/shell.component';
import { abrirShell } from '../apoio/shell';

/**
 * Regressão #956 (ADR 0046): a marca do canto do menu é o seletor de módulos. Trabalho e Notícias saem do menu do
 * Finanças; escolher um módulo troca o menu lateral e abre a primeira tela dele. Só os módulos ligados aparecem
 * (#191, ADR 0064). Botão com aria-expanded e lista de links (WAI-ARIA APG, Disclosure Navigation); Esc fecha e
 * devolve o foco.
 */
describe('Regressão: seletor de módulos no canto do menu', () => {
  const modulo = (id: string, nome: string, ligado = true): Modulo =>
    ({ id, nome, descricao: 'd', acessaInternet: false, destinos: [], ligado });
  const trabalho = modulo('trabalho', 'Trabalho');
  const noticias = modulo('noticias', 'Notícias');
  const rotasDoMenu = (raiz: HTMLElement) =>
    Array.from(raiz.querySelectorAll<HTMLAnchorElement>('nav.menu a')).map((a) => a.getAttribute('href'));

  it('o Finanças primeiro e o Trabalho como primeiro módulo; cada tela numa área só', () => {
    expect(AREAS.map((a) => [a.id, a.modulo ?? null])).toEqual([['financas', null], ['trabalho', 'trabalho'], ['noticias', 'noticias']]);
    expect(AREAS[0].menu).toBe(MENU);
    expect(AREAS.map(inicioDaArea)).toEqual(['/painel', '/trabalho/salario', '/noticias']);
    // O menu do Finanças não tem nada de módulo; o do Trabalho é uma lista simples, sem grupos.
    expect(telasDoMenu(MENU).some((t) => t.rota.startsWith('/trabalho') || t.rota === '/noticias')).toBe(false);
    expect(AREAS[1].menu.some(ehGrupo)).toBe(false);
    const rotas = telasDoMenu().map((t) => t.rota);
    expect(new Set(rotas).size).toBe(rotas.length);
  });

  it('areaDaUrl acha a área pela tela, com filtros e subcaminhos; o Manual não é de nenhuma', () => {
    expect(areaDaUrl('/trabalho/holerites?mes=2026-11')!.id).toBe('trabalho');
    expect(areaDaUrl('/noticias')!.id).toBe('noticias');
    expect(areaDaUrl('/configuracoes?aba=modulos')!.id).toBe('financas');
    expect(areaDaUrl('/manual/trabalho')).toBeNull();
  });

  it('sem módulo ligado: a lista tem só o Finanças, diz quais módulos existem e leva a ligá-los', async () => {
    const t = await abrirShell({ url: '/painel' });
    expect(t.marca().getAttribute('aria-expanded')).toBe('false');
    expect(t.listaModulos()).toBeNull();

    t.marca().click();
    await t.atualizar();
    expect(t.marca().getAttribute('aria-expanded')).toBe('true');
    expect(t.marca().getAttribute('aria-controls')).toBe('lista-modulos');
    expect(t.areas().map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([['/painel', 'true']]);
    expect(t.listaModulos()!.querySelector('.lista-modulos-dica')!.textContent)
      .toContain('Nenhum módulo ligado. Trabalho e Notícias ficam em Configurações › Módulos.');
    const gerenciar = t.listaModulos()!.querySelector<HTMLAnchorElement>('.lista-modulos-gerenciar')!;
    expect(gerenciar.getAttribute('href')).toBe('/configuracoes?aba=modulos');
    expect(gerenciar.textContent!.trim()).toBe('Ligar módulos');
  });

  it('escolher o Trabalho troca o menu, abre o Salário e fecha a lista; o Finanças volta ao Painel', async () => {
    const t = await abrirShell({ url: '/painel', modulos: [trabalho, noticias] });
    expect(rotasDoMenu(t.raiz)).toEqual([...telasDoMenu(MENU).map((i) => i.rota), '/manual']);

    t.marca().click();
    await t.atualizar();
    expect(t.areas().map((a) => a.textContent!.replace(/\s+/g, ' ').trim()))
      .toEqual(['Finanças local e privado', 'Trabalho salário e emprego', 'Notícias as do dia']);
    expect(t.listaModulos()!.querySelector('.lista-modulos-gerenciar')!.textContent!.trim()).toBe('Gerenciar módulos');

    t.areas()[1].click();
    await t.atualizar();
    expect(t.router.url).toBe('/trabalho/salario');
    expect(t.listaModulos()).toBeNull();
    expect(t.marca().textContent).toContain('Trabalho');
    expect(rotasDoMenu(t.raiz)).toEqual([...telasDoMenu(AREAS[1].menu).map((i) => i.rota), '/manual']);
    expect(t.raiz.querySelector('nav.menu .grupo-menu')).toBeNull();
    expect(t.tituloBarra().getAttribute('href')).toBe('/trabalho/salario');
    expect(t.tituloBarra().getAttribute('aria-label')).toBe('Trabalho, ir para Salário');

    t.marca().click();
    await t.atualizar();
    t.areas()[0].click();
    await t.atualizar();
    expect(t.router.url).toBe('/painel');
    expect(t.marca().textContent).toContain('Finanças');
  });

  it('o Manual, que é de todas as áreas, não troca o menu', async () => {
    const t = await abrirShell({ url: '/trabalho/ferias', modulos: [trabalho] });
    await t.router.navigateByUrl('/manual/trabalho');
    await t.atualizar();
    expect(t.marca().textContent).toContain('Trabalho');
    expect(rotasDoMenu(t.raiz)).toContain('/trabalho/ferias');
  });

  it('ligar ou desligar um módulo muda a lista e o menu sem recarregar', async () => {
    const t = await abrirShell({ url: '/trabalho/salario', modulos: [modulo('trabalho', 'Trabalho', false)] });
    // Desligado, a tela do módulo mostra o aviso do portão, e o menu é o do Finanças.
    expect(t.marca().textContent).toContain('Finanças');
    expect(rotasDoMenu(t.raiz)).toContain('/painel');

    TestBed.inject(ModulosService).lista.set([trabalho]);
    await t.atualizar();
    expect(t.marca().textContent).toContain('Trabalho');
    t.marca().click();
    await t.atualizar();
    expect(t.areas().map((a) => a.getAttribute('href'))).toEqual(['/painel', '/trabalho/salario']);
  });

  it('Esc fecha a lista e devolve o foco ao botão; clicar fora também fecha', async () => {
    const t = await abrirShell({ url: '/painel', modulos: [trabalho] });
    t.marca().click();
    await t.atualizar();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await t.atualizar();
    expect(t.listaModulos()).toBeNull();
    expect(document.activeElement).toBe(t.marca());

    t.marca().click();
    await t.atualizar();
    t.raiz.querySelector<HTMLElement>('.pagina')!.click();
    await t.atualizar();
    expect(t.listaModulos()).toBeNull();
    expect(t.marca().getAttribute('aria-expanded')).toBe('false');
  });

  it('no celular, abrir a lista não fecha a gaveta; escolher um módulo fecha', async () => {
    const t = await abrirShell({ celular: true, url: '/painel', modulos: [trabalho] });
    t.botao().click();
    await t.atualizar();
    t.marca().click();
    await t.atualizar();
    expect(t.app().classList).toContain('menu-aberto');
    // Esc com a lista aberta fecha só a lista; a gaveta fica.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await t.atualizar();
    expect(t.app().classList).toContain('menu-aberto');

    t.marca().click();
    await t.atualizar();
    t.areas()[1].click();
    await t.atualizar();
    expect(t.router.url).toBe('/trabalho/salario');
    expect(t.app().classList).not.toContain('menu-aberto');
  });
});
