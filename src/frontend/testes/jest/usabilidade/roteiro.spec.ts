import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvisosService } from '../../../src/app/core/avisos.service';
import { ROTEIROS } from '../../../src/app/compartilhado/roteiro/roteiros';
import { RoteiroComponent } from '../../../src/app/layout/roteiro.component';
import { CHAVE_ROTEIROS, foiVisto, marcarVisto } from '../../../src/app/layout/roteiro';
import { abrirShell } from '../apoio/shell';

@Component({
  imports: [RoteiroComponent],
  template: `
    <button id="antes" type="button">antes</button>
    @if (comAlvos()) {
      <section data-roteiro="alvo-a">A</section>
      @if (comB()) { <section data-roteiro="alvo-b">B</section> }
      <section data-roteiro="alvo-c">C</section>
    }
    <app-roteiro [chave]="chave()" (menuPedido)="menus.push($event)" (menuLiberado)="liberados = liberados + 1" />`
})
class Hospedeiro {
  readonly chave = signal<string | null>('teste');
  readonly comAlvos = signal(true);
  readonly comB = signal(true);
  readonly roteiro = viewChild.required(RoteiroComponent);
  menus: string[] = [];
  liberados = 0;
}

/**
 * Usabilidade do roteiro de primeiro uso (#194, ADR 0076). Referências de docs/UI-UX.md: Nielsen 3 (a pessoa pode pular
 * a qualquer momento e a tela não trava), WCAG 2.1.1 (teclado), 2.4.3 (o foco vai para o balão e volta) e 4.1.2 (papel e
 * nome do balão). O desenho, a posição e a ordem do Tab ficam para o navegador (testes/navegador/roteiro.spec.ts).
 */
describe('Usabilidade: roteiro de primeiro uso', () => {
  let fixture: ComponentFixture<Hospedeiro>;
  let raiz: HTMLElement;
  const balao = () => raiz.querySelector<HTMLElement>('.roteiro-balao');
  const botao = (nome: string) => Array.from(raiz.querySelectorAll<HTMLButtonElement>('.roteiro-balao button')).find((b) => b.textContent!.trim() === nome)!;
  // Sem whenStable: o roteiro espera o alvo com um setInterval, e com os timers falsos ele nunca "estabiliza".
  const atualizar = async () => { fixture.detectChanges(); await Promise.resolve(); fixture.detectChanges(); };
  const passar = async (ms: number) => { jest.advanceTimersByTime(ms); await atualizar(); };
  const montar = async (inicial: Partial<{ chave: string | null; comAlvos: boolean; comB: boolean }> = {}) => {
    fixture = TestBed.createComponent(Hospedeiro);
    raiz = fixture.nativeElement as HTMLElement;
    document.body.appendChild(raiz);
    if ('chave' in inicial) fixture.componentInstance.chave.set(inicial.chave!);
    fixture.componentInstance.comAlvos.set(inicial.comAlvos ?? true);
    fixture.componentInstance.comB.set(inicial.comB ?? true);
    await atualizar();
    await passar(300);   // o primeiro olhar da abertura automática é depois de um intervalo (150 ms)
  };

  beforeEach(() => {
    jest.useFakeTimers();
    // O jsdom não rola nem desenha: o que se confere é o que o componente faz.
    Element.prototype.scrollIntoView = jest.fn();
    ROTEIROS['teste'] = [
      { alvo: 'alvo-a', titulo: 'Primeiro', texto: 'o primeiro assunto.' },
      { alvo: 'alvo-b', titulo: 'Segundo', texto: 'o segundo assunto.' },
      { alvo: 'alvo-c', titulo: 'Terceiro', texto: 'o terceiro assunto.' }
    ];
  });

  afterEach(() => {
    fixture?.destroy();
    fixture?.nativeElement.remove();
    delete ROTEIROS['teste'];
    jest.useRealTimers();
  });

  it('abre sozinho na primeira vez, como diálogo com nome e a contagem, e põe o foco em "Próximo" (WCAG 4.1.2 e 2.4.3)', async () => {
    await montar();
    const b = balao()!;
    expect(b).not.toBeNull();
    expect(b.getAttribute('role')).toBe('dialog');
    expect(b.getAttribute('aria-labelledby')).toBe('roteiro-titulo');
    expect(b.querySelector('#roteiro-titulo')!.textContent).toBe('Primeiro');
    expect(b.textContent).toContain('1 de 3');
    expect(b.textContent).toContain('O primeiro assunto.');   // a frase do passo é minúscula nos dados (serve ao Manual); no balão, inicial maiúscula
    expect(document.activeElement).toBe(botao('Próximo'));
    expect(botao('Voltar').disabled).toBe(true);
    expect(raiz.querySelector('[data-roteiro="alvo-a"]')!.hasAttribute('data-roteiro-ativo')).toBe(true);
  });

  it('a troca de passo é anunciada numa região aria-live, e o foco continua em "Próximo"', async () => {
    await montar();
    const regiao = balao()!.querySelector('[aria-live]')!;
    expect(regiao.getAttribute('aria-live')).toBe('polite');
    expect(regiao.contains(balao()!.querySelector('#roteiro-titulo'))).toBe(true);
    botao('Próximo').click();
    await atualizar();
    await passar(0);
    expect(regiao.textContent).toContain('2 de 3');
    expect(regiao.textContent).toContain('Segundo');
    expect(document.activeElement).toBe(botao('Próximo'));
    expect(raiz.querySelectorAll('[data-roteiro-ativo]').length).toBe(1);
    expect(raiz.querySelector('[data-roteiro="alvo-b"]')!.hasAttribute('data-roteiro-ativo')).toBe(true);
  });

  it('Voltar volta um passo; no último, "Próximo" vira "Concluir", e concluir marca como visto e devolve o foco', async () => {
    await montar();
    botao('Próximo').click(); await atualizar(); await passar(0);
    botao('Voltar').click(); await atualizar(); await passar(0);
    expect(balao()!.textContent).toContain('1 de 3');
    botao('Próximo').click(); await atualizar(); await passar(0);
    botao('Próximo').click(); await atualizar(); await passar(0);
    expect(balao()!.textContent).toContain('3 de 3');
    expect(botao('Concluir')).toBeDefined();
    botao('Concluir').click();
    await atualizar();
    expect(balao()).toBeNull();
    expect(raiz.querySelector('[data-roteiro-ativo]')).toBeNull();
    expect(foiVisto('teste')).toBe(true);
  });

  it('"Pular o roteiro" e Esc fecham, marcam como visto e devolvem o foco para onde estava', async () => {
    const antes = document.createElement('button');
    document.body.appendChild(antes);
    antes.focus();
    await montar();
    expect(document.activeElement).toBe(botao('Próximo'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await atualizar();
    expect(balao()).toBeNull();
    expect(foiVisto('teste')).toBe(true);
    expect(document.activeElement).toBe(antes);
    antes.remove();

    localStorage.clear();
    fixture.componentInstance.chave.set(null);
    await atualizar();
    fixture.componentInstance.chave.set('teste');
    await atualizar(); await passar(300);
    expect(balao()).not.toBeNull();
    botao('Pular o roteiro').click();
    await atualizar();
    expect(balao()).toBeNull();
    expect(foiVisto('teste')).toBe(true);
  });

  it('não abre sozinho se a tela já foi vista', async () => {
    marcarVisto('teste');
    await montar();
    await passar(4000);
    expect(balao()).toBeNull();
  });

  it('trocar de tela no meio fecha o roteiro e não marca como visto', async () => {
    await montar();
    expect(balao()).not.toBeNull();
    fixture.componentInstance.chave.set(null);
    await atualizar();
    expect(balao()).toBeNull();
    expect(raiz.querySelector('[data-roteiro-ativo]')).toBeNull();
    expect(localStorage.getItem(CHAVE_ROTEIROS)).toBeNull();
  });

  it('passo cujo alvo não existe é pulado, e a contagem só conta os que cabem', async () => {
    await montar({ comB: false });
    expect(balao()!.textContent).toContain('1 de 2');
    botao('Próximo').click(); await atualizar(); await passar(0);
    expect(balao()!.querySelector('#roteiro-titulo')!.textContent).toBe('Terceiro');
    expect(balao()!.textContent).toContain('2 de 2');
  });

  it('alvo que some durante o roteiro sai da lista; o que sobra continua', async () => {
    await montar();
    fixture.componentInstance.comB.set(false);
    await atualizar();
    botao('Próximo').click(); await atualizar(); await passar(0);
    expect(balao()!.querySelector('#roteiro-titulo')!.textContent).toBe('Terceiro');
    expect(balao()!.textContent).toContain('2 de 2');
  });

  it('sem nenhum alvo na tela, não abre e não marca como visto, mesmo esperando pelo alvo', async () => {
    await montar({ comAlvos: false });
    await passar(4000);
    expect(balao()).toBeNull();
    expect(foiVisto('teste')).toBe(false);
  });

  it('espera até 3 s o alvo do primeiro passo (os dados chegam depois da tela) e abre quando ele aparece', async () => {
    await montar({ comAlvos: false });
    await passar(1500);
    expect(balao()).toBeNull();
    fixture.componentInstance.comAlvos.set(true);
    await atualizar();
    await passar(300);
    expect(balao()).not.toBeNull();
    expect(balao()!.textContent).toContain('1 de 3');
  });

  it('o passo do menu pede o menu e, ao sair dele, libera; terminar libera também', async () => {
    ROTEIROS['teste'].push({ alvo: 'alvo-a', titulo: 'Menu', texto: 'o menu.', menu: '/painel' });
    await montar();
    for (let i = 0; i < 2; i++) { botao('Próximo').click(); await atualizar(); await passar(0); }
    expect(fixture.componentInstance.menus).toEqual([]);
    botao('Próximo').click(); await atualizar();
    await passar(300);
    expect(fixture.componentInstance.menus).toEqual(['/painel']);
    expect(balao()!.textContent).toContain('4 de 4');
    botao('Voltar').click(); await atualizar(); await passar(10);
    expect(fixture.componentInstance.liberados).toBe(1);
    botao('Próximo').click(); await atualizar(); await passar(300);
    botao('Concluir').click(); await atualizar();
    expect(fixture.componentInstance.liberados).toBe(2);
  });

  it('"Roteiro" abre de novo, do primeiro passo, mesmo com a tela já vista', async () => {
    marcarVisto('teste');
    await montar();
    expect(balao()).toBeNull();
    fixture.componentInstance.roteiro().rever();
    await atualizar(); await passar(0);
    expect(balao()!.textContent).toContain('1 de 3');
    expect(document.activeElement).toBe(botao('Próximo'));
  });

  it('"Roteiro" numa tela sem nenhum alvo à vista avisa, em vez de não fazer nada', async () => {
    const info = jest.spyOn(TestBed.inject(AvisosService), 'info');
    await montar({ comAlvos: false });
    fixture.componentInstance.roteiro().rever();
    await atualizar();
    expect(balao()).toBeNull();
    expect(info).toHaveBeenCalledWith('Nada para mostrar nesta tela agora.');
  });
});

describe('Usabilidade: "Roteiro" na barra de cima', () => {
  it('só a tela com roteiro tem o botão ao lado de "Ajuda"', async () => {
    const painel = await abrirShell({ url: '/painel' });
    const botao = painel.raiz.querySelector<HTMLButtonElement>('.barra-acoes button.botao-roteiro')!;
    expect(botao).not.toBeNull();
    expect(botao.getAttribute('aria-label')).toBe('Rever o roteiro desta tela');
    expect(botao.textContent).toContain('Roteiro');   // o nome acessível contém o texto visível (WCAG 2.5.3)
    expect(botao.nextElementSibling).not.toBeNull();
    expect(botao.previousElementSibling!.classList).toContain('botao-ajuda');
  });

  it('numa tela sem roteiro, o botão não existe', async () => {
    const t = await abrirShell({ url: '/transacoes' });
    expect(t.raiz.querySelector('.botao-roteiro')).toBeNull();
  });
});
