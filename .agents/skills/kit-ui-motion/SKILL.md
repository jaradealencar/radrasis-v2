---
name: kit-ui-motion
description: >-
  Use ao animar uma seção de landing ou página de apresentação em sequência: cena, grupo e item, ícones que se desenham, números que contam, preço em contagem regressiva e eases. Gatilhos PT-BR: orquestrar animação, animar seção, entrada em sequência, ícone se desenhando, contagem de número, ease. English keywords: orchestrate animation, section scene, stagger, draw icon, count up, easing.
---

# Orquestrar animação por cena (I38)

Cada seção é uma **cena**. Os blocos entram numa ordem que conta a história da seção, e cada bloco anima por dentro do seu jeito. Use só `Stagger`, `StaggerGroup`, `StaggerItem`, `DrawIcon` e `CountUp` do kit (`kit.mjs add stagger draw-icon count-up`). Não crie animação solta por componente.

## Modelo: cena → grupo → item

```
Stagger (raiz: gatilho whileInView, once)         gap = ritmo entre os blocos
 └─ StaggerGroup (bloco)                          gap = ritmo entre os irmãos; childrenDelay = espera antes dos filhos
     └─ StaggerItem / DrawIcon / CountUp (folha)  ease, duration, y, scale
```

- Só a raiz tem gatilho. Grupos e folhas herdam `hidden`/`show` por variants do Motion.
- A ordem vem **só** de `gap` e `childrenDelay`.
- **Nunca ponha `delay` em item ou grupo aninhado.** Em variants, o `delay` próprio sobrescreve o atraso que o pai passou e tudo anima junto. Por isso `StaggerItem`, `StaggerGroup`, `DrawIcon` e `CountUp` não têm `delay`. Só a raiz `Stagger` tem `delay` (espera inicial).
- `childrenDelay` num item espera antes de soltar os filhos dele. Use para "primeiro a bolinha, depois o ícone se desenhando".

## Receita

1. **Roteiro primeiro.** Escreva a ordem em frases: cabeçalho → grupo de tópicos → bloco de destaque → CTA. Decida o que entra quase junto (irmãos de um mesmo grupo) e o que entra depois (outro grupo).
2. **Raiz.** `<Stagger gap={0.4}>` na seção. O `gap` aqui é o intervalo entre os blocos (0,2 a 0,45 s).
3. **Grupo de itens quase simultâneos.** `<StaggerGroup as="ul" gap={0.06}>` com um `StaggerGroup as="li"` por tópico. Cada tópico anima por dentro:
   - bolinha: `<StaggerItem as="span" y={0} scale={0.5} childrenDelay={0.2}>` com o ícone dentro;
   - ícone: `<DrawIcon>` (se desenha do zero, depois da bolinha);
   - texto: `<StaggerItem as="span" y={10}>` (entra depois, pelo `gap` do `li`, 0,3 s).
4. **Bloco de destaque (card, preço).** `<StaggerGroup y={32} duration={0.6} gap={0.12} childrenDelay={0.2}>`: o card sobe, e os filhos entram em ordem (rótulo, preço, lista, botão).
5. **Número.** `<CountUp value={84} from={150} prefix="R$ " duration={1.6} />`. Preço conta de cima para baixo para passar a sensação de valor baixo (`from` redondo acima do valor). Estatística conta de 0 para cima. Use `decimals` quando houver casas.
6. **Eases.** `MOTION_EASE`: `out` para entrar (padrão), `in` para sair, `inOut` para traço do ícone. Todo item aceita `ease="in" | "out" | "inOut"`.
7. **Sem pulo de layout.** Só `opacity`, `transform` e traço do SVG. Reserve a altura de linhas que aparecem só em alguns cards (ex.: preço de mercado riscado) para os preços alinharem.

## Tempos de referência

| O quê | Valor |
| --- | --- |
| Entrada de item | 0,4 a 0,6 s, `out` |
| Ícone se desenhando | 0,8 s, `inOut` |
| Contagem de número | 1,2 a 1,6 s, `out` |
| `gap` entre irmãos de lista | 0,05 a 0,06 s |
| `gap` entre bolinha e texto | 0,25 a 0,3 s |
| `gap` entre blocos da cena | 0,2 a 0,45 s |
| Cena inteira | até ~2,5 s; seção mais longa que isso cansa |

## Regras

- Dispara uma vez (`whileInView`, `once`). Não repete ao rolar de volta.
- Movimento reduzido: tudo já pronto (ícone inteiro, número final). O `Stagger` remonta com `key` quando a preferência muda, e o `theme` tem a regra `.draw-icon` com `stroke-dashoffset: 0` em `prefers-reduced-motion`.
- `DrawIcon` recebe o ícone Lucide como `children` (elemento criado no servidor); componente Lucide não atravessa a fronteira servidor/cliente como prop.
- Animação nunca bloqueia clique nem leitura. O texto existe no DOM desde o início (opacidade, não `display`).
- `aria-hidden` nos ícones decorativos; `CountUp` expõe o valor final em `aria-label`.

## Como verificar

1. `tsc`, `eslint` e `kit.mjs audit --to .` com 0 erros.
2. Medir a ordem no navegador (Playwright): role até a seção, leia `getComputedStyle(...).opacity` e `--count`/`--draw` a cada ~100 ms e confira a linha do tempo: cabeçalho → tópicos → card → preço descendo → itens → botão.
3. Capturas em desktop e celular, claro e escuro, e uma rodada com `reducedMotion: "reduce"` (tudo visível de imediato).
4. Medir a altura da seção em 800 px (I37): se passar, enxugue em vez de aumentar a rolagem.
5. Se uma peça aparecer "junto" quando devia vir depois, procure um `delay` aninhado.

## Armadilhas já vistas

- `delay` em item aninhado: anula o atraso do pai (tudo anima junto).
- `useHydratedReducedMotion` devolve `false` no servidor; sem o `key` na raiz o estado reduzido não aplica depois da hidratação.
- O dev server (Turbopack) pode servir CSS antigo; um `touch` no CSS global força a recompilação.
- Número grande quebra linha no celular: `whitespace-nowrap` e fonte menor no `sm`.
