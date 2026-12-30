# Ramp Rivals — Corridas 3D low-poly

Jogo de condução para telemóvel e navegador, feito em Expo SDK 58. A solo, estão disponíveis quatro mapas: Rota dos Cumes, Cidade Néon, Vale Dourado e Circuito Lunar, todos com três voltas. As 15 carroçarias têm a mesma física. A competição online mantém temporariamente o circuito original.

O estado confirmado das funcionalidades, versões instaladas e próximos passos está em [docs/implementation-plan.md](docs/implementation-plan.md). O nome apresentado é **Ramp Rivals**; os identificadores técnicos existentes, os nomes dos veículos e **Desafio da Serra** são preservados. A autenticação, os perfis e os resultados de competição usam Supabase: segue [as instruções de configuração](docs/supabase-setup.md) para aplicar a migração e configurar cliente/servidor. Sem credenciais, os quatro percursos a solo continuam disponíveis; a validação contra um projeto Supabase real está pendente.

No menu principal, abre a **Garagem** para escolher o carro. Seleciona um **Percurso** e prime **Jogar**. Podes visitar as definições ou o perfil antes de carregar a pista. Para multiplayer, abre **Lobby** e cria uma sala ou introduz o código de convite. Durante a condução, **Menu → Sair para o menu principal** fecha a cena.

## Visual 3D procedural

A paisagem é gerada por código em `src/game/landscape.ts`: chão triangulado, montanhas facetadas, pinheiros e vegetação com uma semente fixa. O cenário decorativo não modifica as colisões, a largura das pistas nem as alturas do terreno; o modo de gráficos reduzidos oculta os elementos decorativos mais pequenos, mantendo os pinheiros e as montanhas. As cores comuns estão em `src/game/visual-theme.ts`.

As texturas dos materiais também são geradas por código, em `src/game/procedural-textures.ts`: asfalto granulado, terra, relva, pedra com veios, cimento, pintura, metal escovado, borracha e folhagem. São nove mapas RGBA de 128×128, repetíveis, com mipmaps e partilhados por toda a cena. As coordenadas UV definem a escala de cada padrão; nenhuma textura altera a geometria ou as colisões.

### Neblina exponencial

O cenário utiliza `THREE.FogExp2`, que aumenta gradualmente a neblina com a profundidade da câmara. A densidade normal (0,0075) preserva a leitura dos obstáculos próximos; nos gráficos reduzidos (0,0115) a neblina disfarça a menor distância de desenho. O efeito não altera as regras nem a física.

### Noise displacement

`src/game/noise-displacement.ts` usa value noise coerente com três oitavas para deslocar os vértices das montanhas e da geometria partilhada da vegetação rasteira. A serra é tessellada em anéis, com elevação e cristas irregulares; o anel exterior fica preso ao chão e a dimensão horizontal mantém-se dentro da área decorativa original. A geometria deslocada é criada uma vez, antes das normais, texturas e baked lighting. A estrada, o piso de condução e os colisores continuam exatamente iguais.

### GPU instancing

O jogo usa `THREE.InstancedMesh` para troncos, copas, vegetação rasteira e barreiras repetidas do circuito. Cada grupo tem uma geometria e um material partilhados, com uma matriz e uma cor por instância. A escolha depende do suporte WebGL 2 ou da extensão `ANGLE_instanced_arrays` e das respetivas funções de desenho. Nos dispositivos que não as disponibilizam, mantém-se o agrupamento CPU com as mesmas posições, cores e colisões. O cálculo das sombras baked percorre as matrizes de instância para manter o mesmo cenário.

### Reflexos planares

O pavimento polido da garagem e uma zona molhada no início do circuito utilizam um único `Reflector` do Three.js. A câmara espelhada renderiza a cena num render target RGBA8 de 384×256, com mistura translúcida e Fresnel. As duas zonas são coplanares, o efeito só é atualizado quando o veículo está próximo (máximo de 30 vezes por segundo) e é desativado nos gráficos reduzidos. Não altera o atrito nem as colisões. Se o dispositivo não suportar o framebuffer, mantém a superfície original.

### Baked lighting

`src/game/baked-lighting.ts` projeta, uma vez durante o carregamento, os triângulos dos objetos estáticos na direção do sol sobre uma atlas de 1024×1024. Um mapa guarda visibilidade solar e oclusão ambiente; o outro aproxima a luz difusa refletida. Usa UVs secundárias (`uv1`), independentes das texturas dos materiais. O cenário normal e o desafio têm bakes separados, reutilizados durante a sessão. Não é uma simulação de iluminação global por path tracing: é uma aproximação determinística, leve e adequada à escala do jogo.

As árvores, montanhas e estruturas fixas não precisam de recalcular as suas sombras em cada frame. Os carros e o relevo físico continuam com sombras dinâmicas; os gráficos reduzidos mantêm a iluminação pré-calculada, sem o custo desse passe de sombras em tempo real.

Os materiais emissivos usam `MeshStandardMaterial.emissive` para faróis, travões, letreiro, checkpoints e objetos de competição. Os halos locais são sprites aditivos com uma textura radial de 64×64 gerada por código. O brilho dos travões reage ao comando de travagem local; os checkpoints continuam a usar o estado real da corrida. Os gráficos reduzidos desativam os halos, mas mantêm as cores e os materiais emissivos.

### Normal maps

As nove texturas têm também normal maps procedurais de 128 × 128 px em tangent space. Um campo de alturas derivado do albedo e de noise periódico é convertido em vetores unitários através de diferenças centrais, incluindo nas bordas do tile. As intensidades são diferentes por material: grão no asfalto, sulcos na borracha, irregularidades na pedra e relevo discreto na pintura. O shader PBR amostra a textura linear RGB com o mesmo UV das restantes maps, sem adicionar polígonos, mudar a silhueta ou afetar a física.

### Roughness maps

Cada uma das nove texturas procedurais tem uma roughness map RGBA8 de 128 × 128 px, gerada com o mesmo UV e noise. O canal verde guarda a variação linear da rugosidade, multiplicada pela rugosidade base do material PBR. Pintura e metal têm zonas mais polidas; asfalto, terra, borracha e vegetação mantêm superfícies sobretudo mates. Os mapas são partilhados e reutilizados por material, sem novos modelos ou passes, e libertados ao fechar a cena. A aderência física dos pneus não é alterada.

### Color grading

`src/game/color-grading.ts` gera uma LUT 3D de 32³ cores, guardada em 32 azulejos de uma textura RGBA8 de 256 × 128 px. A curva de contraste, saturação moderada e split toning arrefecem as sombras e aquecem os destaques. A LUT é aplicada após a tonemapping, reflexos, bloom e iluminação volumétrica, na mesma passagem e cópia GPU do motion blur, também quando o carro está parado. O HUD permanece intacto. A qualidade reduzida desativa esta passagem, e contextos sem cópia de framebuffer mantêm a imagem original.

### Motion blur

`src/game/motion-blur.ts` calcula um vetor de movimento entre as matrizes da câmara atual e anterior. A partir de 24 km/h, cinco amostras do framebuffer espalham o movimento no sentido calculado, com intensidade gradual e limite máximo. A exposição passa de 1/40 para 1/60 s, com menor deslocamento máximo e mistura mais suave. A profundidade aproximada favorece o asfalto próximo e a caixa projetada do carro protege a sua nitidez. A interface continua separada da cena 3D. A câmara livre, reinícios, gráficos reduzidos e dispositivos sem cópia de framebuffer ficam sem este efeito. É uma aproximação de movimento da câmara em screen space, não um motion blur por objeto com vetores de velocidade e profundidade reais.

### Procedural noise atmosférico

`src/game/atmosphere-noise.ts` usa value noise periódico e fBm de quatro oitavas para gerar uma textura RGBA8 de 128 × 128 px. O céu projeta o campo numa camada alta, criando nuvens irregulares em vez de geometria, e a iluminação volumétrica usa outro canal para variar a densidade da névoa no espaço. Ambas partilham a textura e um vetor de vento animado. Os gráficos reduzidos mantêm o céu e o sol, mas omitem as nuvens e o raymarch volumétrico.

### HDRI sky

`src/game/hdr-sky.ts` gera uma imagem equiretangular de 360° de 512 × 256 px em RGBA16F linear. O disco solar guarda radiância superior a 1.0; o céu visível usa a imagem com compressão dos valores altos e mantém a camada animada de nuvens. O PMREM do Three gera uma cubemap pré-filtrada para iluminação e reflexos por imagem (IBL), usada pelos materiais PBR de acordo com a sua rugosidade. A imagem é procedural, não uma fotografia HDRI, e a iluminação ambiente representa o céu base (as nuvens são uma camada dinâmica visual). A pré-filtragem é feita uma vez; GPUs sem renderização half-float mantêm o céu procedural anterior. A qualidade reduzida mantém o céu e desativa a IBL.

### Céu e sol

O céu usa um shader procedural com gradiente atmosférico, disco solar e halo angular. A mesma direção solar, definida em `visual-theme.ts`, é usada pela luz direcional, pelo atlas de sombras e pela dispersão volumétrica. O céu permanece infinito e visível em qualidade reduzida; a câmara de seguimento foi ligeiramente reenquadrada para mostrar o sol baixo no horizonte.

### Ambient occlusion (SSAO)

Além do AO estático no atlas de baked lighting, `src/game/ambient-occlusion.ts` reconstrói posições e normais aproximadas em view space a partir de uma textura de profundidade de hardware anexada ao framebuffer da máscara de bloom. Doze amostras numa vizinhança de 1,55 m estimam a oclusão junto ao chão, carros, barreiras e outras superfícies visíveis; o efeito desvanece à distância e é limitado a 34%. O resultado é guardado no canal alfa do buffer volumétrico e composto com a imagem antes do bloom, sem um passe adicional. Não é oclusão global nem uma simulação de luz completa. Nos gráficos reduzidos ou em GPUs sem suporte à textura de profundidade, mantém-se o AO pré-calculado; o bloom e a luz volumétrica conservam o caminho anterior.

### Volumetric light

`src/game/volumetric-light.ts` integra a dispersão da luz solar em 28 amostras ao longo dos raios da câmara, numa névoa cuja densidade diminui com a altura. O canal azul do atlas de baked lighting guarda a altura dos obstáculos na projeção solar, permitindo sombras volumétricas de árvores, montanhas e estruturas. A máscara de bloom guarda a profundidade no canal alfa, limitando cada raio à superfície visível. O efeito usa um render target RGBA8 de até 384 px, sem renderizar novamente a geometria. É uma aproximação de dispersão única com sombras estáticas, não iluminação volumétrica física completa. Gráficos reduzidos e framebuffers incompatíveis mantêm a imagem normal.

### Bloom seletivo

`src/game/bloom.ts` desenha uma máscara de emissão a resolução reduzida (máximo de 512 px no lado maior), mantendo a profundidade dos objetos opacos. Dois filtros gaussianos, horizontal e vertical, espalham o brilho dos faróis, travões, checkpoints ativos, letreiro e recolhas; o resultado é somado à imagem final. O céu, a relva e as superfícies iluminadas não entram na máscara. Usa dois render targets RGBA8 sem MSAA, sem dependências adicionais nem iluminação dinâmica. A qualidade reduzida desativa o pós-processamento; se o framebuffer não for suportado, mantém a renderização normal e os halos locais. A validação de desempenho em dispositivos físicos continua pendente.

Os veículos são criados em `vehicle-model.ts` e `trail-models.ts`, usando um chassis físico comum e carroçarias distintas. A garagem usa imagens transparentes renderizadas a partir desses mesmos modelos. Para as regenerar, executa `npm run preview:vehicles`, abre http://127.0.0.1:4174, escolhe cada carro e guarda o PNG correspondente em `assets/menu/`. O estúdio funciona apenas no computador local.

`npm run test:visuals` verifica a geração determinística, a margem livre junto aos percursos, o piso plano, o número de malhas e as imagens RGBA. Os testes de física e do Desafio da Serra continuam separados.

## Preparar uma demonstração com dois telemóveis

1. No projeto Supabase de teste, ativa Email/Password e configura o envio de email. Se a confirmação estiver ativa, inclui `{{ .Token }}` no template **Confirm signup** para introduzir o código na aplicação.
2. Aplica os ficheiros de `supabase/migrations/` por ordem de timestamp. No SQL Editor, executa uma vez cada migração pendente: `20261113000100_profiles_and_results.sql`, `20261113000200_multiplayer_rounds.sql`, `20261113000300_race_economy.sql` e `20261113000400_garage_persistence.sql`. Com a CLI ligada ao projeto correto, podes usar `supabase db push`.
3. Copia `.env.example` para `.env.local`. Preenche `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `EXPO_PUBLIC_MULTIPLAYER_URL`. Para uma demonstração na rede local, usa o IPv4 do computador, por exemplo `http://192.168.1.20:2567`.
4. Copia `server/.env.example` para `server/.env.local`. Define `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` do mesmo projeto. Guarda `SUPABASE_SECRET_KEY` exclusivamente neste ficheiro do servidor, ignorado pelo Git. Os valores iniciais são `PORT=2567` e `RECONNECT_WINDOW_SECONDS=30`.
5. Com Node 22.13+ e dependências instaladas (`npm ci`), executa `npm run server:dev` num terminal e `npx expo start --lan --go` noutro. Liga os dois telemóveis à mesma rede Wi-Fi do computador. Confirma que ambos conseguem abrir `http://<IPv4-do-computador>:2567/health` e lê o QR do Metro com Expo Go compatível com SDK 58. Permite o acesso aos portos do servidor e do Metro na rede privada. Para usar um navegador como segundo jogador, prime **w** no Metro. Reinicia os processos depois de mudar variáveis.
6. No perfil do menu principal, usa uma conta diferente por jogador. Confirma o email se solicitado e escolhe nome e cor. Seleciona o carro e abre **Lobby**. O anfitrião cria a sala e o segundo jogador introduz o código no mesmo servidor. Cada jogador marca **Estou pronto**. O anfitrião escolhe **Demo · 3 pontos** antes de iniciar.
7. Segue os checkpoints por ordem e cruza a meta. Passa sobre moedas e combustível. Na rampa, roda no ar com Q/E ou os botões de pirueta e aterra de forma estável. Observa no HUD o prémio pendente, o depósito e o saldo confirmado. Em **Resultados**, compara o tempo, o ponto do vencedor e as moedas guardadas. Uma ronda sem chegada válida termina sem ponto.
8. Na garagem entre rondas, escolhe a carroçaria e confirma o saldo. Marca **Estou pronto** e inicia a ronda seguinte; as melhorias de desempenho estão suspensas. Repete até um jogador somar três vitórias. Em **Normal**, são necessárias 15 vitórias. No fim, consulta as rondas e movimentos no perfil.

O guia de configuração detalha as permissões, a confirmação de email e as falhas de persistência. [Configuração Supabase](docs/supabase-setup.md)

## Abrir

```sh
npm run setup
npm start
```

Depois de clonar, entra na pasta que contém o `package.json` e executa **`npm run setup`**. O comando requer Node.js 22.13+ (recomendado Node 24), instala as dependências exatas do lockfile, verifica TypeScript, compila o servidor multiplayer e exporta a versão web. Funciona em Windows, macOS e Linux. No PowerShell com scripts bloqueados: `npm.cmd run setup`.

Para repetir `setup` num projeto já aberto, termina primeiro o Expo/Metro e os processos locais do projeto com Ctrl+C. No Windows, estes processos podem bloquear ficheiros das dependências durante a reinstalação. Para recompilar sem reinstalar, usa `npm run build`.

Com as dependências já instaladas, **`npm run build`** volta a compilar tudo. O servidor fica em `build-server/` e a versão web em `dist/`. Para executar o servidor local usa `npm run server:start`; para desenvolver o jogo usa `npm start`. O comando não publica no Render nem gera ficheiros de instalação Android/iOS.

Abre no Expo Go físico compatível com SDK 58 ou num emulador com Expo Go. A cena usa o contexto OpenGL nativo de `expo-gl`, Three.js e cannon-es. Para abrir no navegador: `npm run web`. O desenvolvimento mantém Expo Go e web, sem eject, prebuild ou development builds.

O Three.js e os respetivos tipos estão fixados na versão `0.162.0` para aceitar os contextos `WebGLRenderingContext` expostos por versões nativas do Expo Go. As versões r163 e posteriores rejeitam esses contextos no arranque. Depois de atualizar dependências, reinicia o Metro com `npx expo start --clear` e volta a abrir a aplicação no telemóvel.

Em PowerShell com execução de scripts bloqueada, usa `npm.cmd` e `npx.cmd`.

## Publicar o jogo na Vercel

A versão web está configurada para alojamento estático, com `vercel.json` na pasta do `package.json`. O jogo abre diretamente no navegador dos teus amigos, sem instalar o Expo. A Vercel aloja o jogo e os ficheiros de som; o servidor multiplayer continua no Render, em `https://serrarunner.onrender.com`.

1. Envia as alterações para o teu repositório no GitHub.
2. Na Vercel, escolhe **Add New → Project** e importa o repositório.
3. Em **Root Directory**, escolhe a pasta que contém `package.json` e `vercel.json`. Usa **Framework Preset: Other**. A configuração define a instalação como `npm ci --include=dev`, o build como `npm run web:build` e a pasta de saída como `dist`.
4. Opcionalmente, define `EXPO_PUBLIC_MULTIPLAYER_URL=https://serrarunner.onrender.com` nas variáveis de ambiente. Este já é o endereço usado por defeito.
5. Carrega em **Deploy** e partilha o endereço público de produção que a Vercel gerar.

Para jogarem juntos, inicia sessão em **Menu → Entrar / Registar**, abre **Menu → Online**, cria uma sala e envia o código aos teus amigos. Eles entram nas suas contas, abrem **Online** e usam o código. Cada sala aceita quatro jogadores. Mantém o serviço do Render ativo e publica cliente e servidor com protocolo 14 e o mesmo projeto Supabase. O teu computador não precisa de ficar ligado depois de ambos os serviços estarem publicados.

Para verificar a exportação antes de publicar, usa `npm run web:build`: gera `dist/index.html`, as restantes páginas e os assets. As instruções oficiais do [Expo para publicar websites](https://docs.expo.dev/guides/publishing-websites/) descrevem a exportação estática e o alojamento na Vercel.

## Controlos

- Telemóvel: mantém premidos os botões de direção e Acelerar, Recuar ou Travar. Podes acelerar e virar em simultâneo.
- Computador: WASD ou setas; Espaço trava; R repõe o carro.
- **Jogar nível** (tecla N): abre a escolha de veículo para o **Desafio da Serra** a solo. Escolhe Vale Rally, Rocha Crawler, Teddy Turbo, Expresso a Vapor, Resgate 112, Maré Roadster, Elétrico da Ribeira, Carroça da Aldeia, Falcão R, Atlântico GT, Apex F1, Atlas Sport, Phantom GT, Titan Cab ou Patrulha Azul, com desempenho igual. Depois de 3 segundos de contagem decrescente, completa uma volta de aproximadamente 846 m com 30 checkpoints: reta de lançamento, chicane, túnel de 24 m, ponte estreita elevada, curva norte, lombas, slalom de cinco obstáculos, duas rampas e curva final. Arcos e setas indicam a sequência; o cronómetro e distância ao próximo checkpoint ficam no ecrã. **Renascer** (R), sempre visível, regressa ao último checkpoint sem acrescentar segundos. Na meta, podes repetir, trocar de carro ou regressar à condução livre. Os melhores tempos da sessão são separados por veículo. **Menu → Escolher carro para o desafio** abre o seletor; fechar sem iniciar retoma a tentativa. Seletores/perda de foco conservam a pausa existente; o menu de condução mantém o cronómetro a decorrer e avisa disso. O modo cronometrado só está disponível fora de uma sala online.
- **Buzina**: clica no botão **Buzina** ou carrega uma vez na tecla **B**. Cada clique dá um toque curto com um tom aleatório (grave, médio ou agudo), diferente do anterior. Podes clicar várias vezes seguidas para criar uma sequência de sons.
- Transmissão definida automaticamente pelo percurso escolhido: mais força no todo-o-terreno, relação normal no plano/circuito e nos modos cronometrados. Sem botões de mudanças ou atalhos L/H. O velocímetro e a marcha-atrás mantêm-se.
- Câmara: alterna entre vista de três quartos, traseira e **Livre** (tecla C no computador). Em Livre, arrasta numa zona livre do ecrã com o dedo ou rato para orbitar à volta do jeep. A orientação mantém-se quando o carro vira; podes continuar a usar os pedais com outros dedos. A altura da câmara acompanha o relevo.
- **Testar terreno** (tecla T): coloca o jeep na entrada da pista e seleciona Low. Segue as bandeiras: rampa de 4 m, lombas desencontradas para testar a articulação da suspensão e subida de 7 m com inclinação lateral. Também podes conduzir até à pista, à esquerda da garagem. O relevo visual e as colisões usam a mesma grelha de alturas.
- **Circuito** (tecla P): entra no Circuito da Serra em High. Percurso fechado de aproximadamente 400 m, com asfalto de 12 m de largura, reta de partida, curvas rápidas, zona em S, pianos vermelhos/brancos, setas de direção e barreiras com colisão. A grelha tem quatro lugares, usados também no multiplayer. No circuito, **Repor** (R) regressa à grelha. A ligação por estrada à direita da garagem permite entrar a conduzir.
- Repor: recoloca o jeep na posição inicial, incluindo se capotar.
- Som: o botão **Som: ligado/desligado** ativa ou silencia os motores e as buzinas. O som começa depois da primeira interação com o jogo.

## Sons dos veículos

Para substituir qualquer motor ou a buzina, coloca os teus ficheiros em `assets/audio/` e altera os caminhos em [`assets/audio/sounds.ts`](assets/audio/sounds.ts). O guia em [`assets/audio/README.md`](assets/audio/README.md) explica os formatos, os loops e como evitar sobrescrever os teus sons.

Cada veículo toca uma gravação de motor de cada vez. O acelerador seleciona o som sob carga ou o som com o pedal solto. As mudanças dependem da velocidade ao longo do carro e exigem pelo menos 5,5 segundos a acelerar na relação atual. Há quatro mudanças para a frente em High, duas em Low e uma relação de marcha-atrás. Numa passagem, a mesma gravação baixa de tom e recupera à medida que o carro ganha velocidade. No multiplayer ouve-se quando outro condutor levanta o pé. O volume diminui com a distância até aos 60 metros. Ao abrir menus ou perder o foco, o som baixa gradualmente e os comandos são libertados.

As gravações seguem com o jogo. Podes ajustar o volume dos motores com `engineVolume` no [catálogo de sons](assets/audio/sounds.ts). Os créditos e as instruções para usar os teus ficheiros estão no [guia dos sons](assets/audio/README.md).

No navegador, o som usa Web Audio com os ficheiros descodificados em memória. A rotação e o volume mudam por rampas no relógio do áudio, e o mesmo loop mantém a sua fase ao silenciar e retomar. Em iOS/Android, a reprodução usa `expo-audio` e os ficheiros em cache.

A buzina usa um loop original de dois tons, em leitores separados dos motores. O som mantém-se enquanto o botão estiver premido e o tom muda conforme a duração do toque. No multiplayer, os outros jogadores ouvem o mesmo tom até 80 m, com volume reduzido pela distância. Ao perder o foco, abrir menus, desligar o som ou perder a ligação, a buzina deixa de tocar; o servidor também liberta comandos sem atualizações. `npm run audio:generate` regenera a buzina e os quatro motores sintetizados alternativos.

## Veículos

Abre **Veículos** (tecla V no computador) para comparar os modelos. **Testar na pista** coloca o modelo escolhido na mesma entrada do percurso, em Low; **Testar no plano** coloca-o na garagem em High. A simulação fica em pausa enquanto o seletor está aberto. Podes voltar ao seletor e trocar de veículo a qualquer momento; a câmara mantém o modo escolhido e os comandos anteriores são libertados.

| Modelo | Aparência | Peso | Limite teórico High |
| --- | --- | --- | --- |
| Vale Rally | Carroçaria baixa, livery, spoiler e jantes desportivas | 700 kg | 137 km/h |
| Rocha Crawler | Carroçaria aberta, gaiola e estilo todo-o-terreno | 700 kg | 137 km/h |
| Teddy Turbo | Carrinho metálico com urso de peluche e faróis | 700 kg | 137 km/h |
| Expresso a Vapor | Locomotiva com caldeira, chaminé e rodas de raios | 700 kg | 137 km/h |
| Resgate 112 | Ambulância com luzes azuis e faixas de emergência | 700 kg | 137 km/h |
| Maré Roadster | Descapotável de dois lugares com interior em pele | 700 kg | 137 km/h |
| Elétrico da Ribeira | Elétrico português com janelas e bancos de madeira | 700 kg | 137 km/h |
| Carroça da Aldeia | Carroça de madeira com barril e rodas de raios | 700 kg | 137 km/h |
| Falcão R | Moto desportiva de duas rodas visuais | 700 kg | 137 km/h |
| Atlântico GT | Lancha de recreio com casco em V e motor fora de borda | 700 kg | 137 km/h |
| Apex F1 | Monolugar com halo, asas, difusor e rodas slick | 700 kg | 137 km/h |
| Atlas Sport | SUV desportivo, tejadilho panorâmico e jantes de liga leve | 700 kg | 137 km/h |
| Phantom GT | Coupé preto de agente secreto, capot longo e fastback | 700 kg | 137 km/h |
| Titan Cab | Camião europeu de cabine avançada e quinta roda | 700 kg | 137 km/h |
| Patrulha Azul | Carro de polícia branco e azul com barra LED | 700 kg | 137 km/h |

Os três usam exatamente o mesmo chassis de colisão, massa/inércia, posição e raio das rodas, aderência, relações de transmissão, motor, travagem, direção, suspensão e controlo aéreo. A altura visual da carroçaria é independente da física. A suspensão de saltos da Rota dos Cumes também é comum. Os sons e o combustível (12 L, 0,08 L/s à carga base) são partilhados. Os valores de velocidade são limites da transmissão; a velocidade real depende da aceleração e do percurso. Serra 4×4 e Serra GT3 deixam de ser selecionáveis, mas os registos anteriores conservam os seus nomes. A garagem usa imagens regeneradas dos modelos atuais.

Para adicionar uma carroçaria, acrescenta uma aparência ao catálogo de vehicles.ts e uma função de geometria na fábrica vehicle-model.ts/trail-models.ts; não cries novos parâmetros físicos. O servidor só admite os IDs ativos. As compras de melhorias de desempenho estão suspensas e os níveis históricos são preservados na persistência, sem efeitos na força, depósito ou controlo aéreo. As moedas continuam a ser recolhidas e guardadas. Não é necessária uma migração destrutiva para retirar modelos do catálogo. O teste test:vehicles compara o estado físico dos onze carros a cada tick nos três tipos de mapa, incluindo níveis históricos diferentes, e o teste test:garage confirma que as compras suspensas não debitam saldo.


## Multiplayer

Inicia sessão e abre **Online** (tecla M no computador), indica o servidor e cria uma sala ou entra com um código. O servidor valida o token Supabase e usa o nome/cor do perfil autenticado. Até quatro jogadores partilham o terreno, com física e colisões calculadas num servidor Node.js/Colyseus. O modo individual continua disponível sem conta. **Sair da sala** volta ao modo individual.

O **lobby Online** permite escolher um dos quinze modelos e mostra nome, cor e pronto. O anfitrião inicia com 2–4 jogadores ligados e todos prontos. Seguem-se contagem, corrida no circuito de 399 m, resultados e garagem para outra ronda ou fim. Cada vitória vale **1 ponto**; ganha quem atinge **15** (demo: 3). As entradas ficam bloqueadas após o início, mantendo reconexões válidas. Checkpoints, recuperação, meta, vencedor e pontos são validados no servidor, com colisões preservadas. O carro local usa predição/reconciliação; adversários usam interpolação. Regras e provas de 60/20 Hz: [competição multiplayer](docs/multiplayer-competition.md).

Perder ligação ou passar para segundo plano reserva o lugar durante **30 segundos**, configuráveis no servidor. O regresso exige o token de reconexão e a mesma conta Supabase, mantendo carro, pontos, saldo, melhorias, combustível e progresso. O carro continua físico com travão e sem comandos/buzina. O ecrã mostra o prazo e só confirma sucesso após receber o estado completo. Expirar liberta o lugar; o código não recupera a identidade anterior. O anfitrião só é transferido na saída definitiva/expiração. Não existe recuperação após reinício do servidor ou ao fechar/recarregar a aplicação.

Antes de começar a competição por rondas, **Treino individual · guardar volta** mantém a volta cronometrada anterior. Os 30 checkpoints do **Desafio da Serra** continuam exclusivamente no desafio local, com melhores tempos da sessão por veículo e renascimento sem penalização de tempo. Em **A minha conta**, podes editar nome/cor, consultar resultados/pontos, saldo, estatísticas e histórico. Aplica as treze migrações: [Supabase](docs/supabase-setup.md).

Entre rondas, abre **Online / Garagem**, escolhe o aspeto e confirma o saldo. As melhorias de desempenho estão suspensas para manter igualdade; níveis e movimentos históricos não são apagados. Resultados, pontos, recompensas e estatísticas continuam a ser guardados numa transação idempotente.

Nas rondas, **Q/E** ou **Rodar atrás/à frente** controlam o carro só no ar. Cada volta completa rende 25 moedas após aterragem válida; quedas e recuperação anulam o prémio pendente. Moedas e combustível são recolhas individuais, uma vez por ronda. O HUD mostra combustível, saldo e prémio pendente; a zero não há propulsão e recuperar não reabastece. A variante v2 inclui uma rampa lateral opcional, preservando tempos anteriores e os modos locais. Regras, persistência e testes pendentes: [economia da competição](docs/race-economy.md).

O servidor está configurado para alojamento público com `render.yaml`; o endereço por defeito é `https://serrarunner.onrender.com`. A disponibilidade e a versão desse serviço precisam de ser confirmadas no alojamento. Segue [as instruções de publicação e teste](server/README.md). Para testar no computador: `npm run server:dev` e usa `http://localhost:2567` no menu Online. Para redes diferentes, usa a URL HTTPS/WSS do serviço publicado.

Ecrã fixado na horizontal em mobile. Direção e pedais grandes em lados separados; travão, acelerador, marcha-atrás e buzina têm zonas próprias. O velocímetro ocupa o centro, com **Câmara** e **Recuperar** sempre visíveis. **Menu → Os teus controlos** permite aumentar botões e trocar os lados, guardando a preferência no dispositivo. Os controlos seguem cada dedo: podes acelerar/virar/travar em simultâneo e levantar um dedo mantém os restantes. Abrir o menu, sair da aplicação ou perder foco liberta os comandos. Teclado preservado; **Esc** abre/fecha o menu. A validação visual e em dispositivo físico do novo layout continua pendente.

**Menu → Som, vibração e imagem** guarda as definições no dispositivo. Desligar som inclui motores e buzinas em todos os modos. Qualidade reduzida desliga sombras e decoração para aliviar o desenho, preservando física/colisões. As instruções de cada modo estão no mesmo menu; no formato compacto, o Desafio da Serra também se abre aí. O HUD adapta-se à condução, Desafio ou competição. Ver [interface e validação](docs/interface-validation.md): exportações e testes automáticos disponíveis; medição da meta de 30 FPS e testes em Expo Go/navegador reais pendentes.

## Física e modelo

Vale Rally e Rocha Crawler usam carroçarias procedurais e rodas com dimensões comuns. Os materiais são locais e não requerem descarregamentos de modelos ou texturas.

Física com gravidade, colisão com o chão, chassis de 700 kg, tração nas quatro rodas, suspensão independente por raycast, aderência dos pneus, direção suavizada e travagem antes de inverter o sentido. Velocidade aproximada máxima: 83 km/h para a frente e 29 km/h em marcha-atrás. A câmara segue o veículo com suavização. Ao sair dos limites físicos ou capotar, o veículo renasce.

O contacto da suspensão considera o contorno e a largura dos pneus para detetar lombas e o lado mais alto das inclinações. Colisores nos pneus, colocados no limite de compressão da suspensão, apoiam o carro quando tomba de lado e impedem que a suspensão comprima além do seu curso. Estes colisores não acrescentam atrito à aderência já calculada pelas rodas. O chassis tem a parte inferior chanfrada junto dos para-choques e baixo atrito contra o terreno para raspar e deslizar nas lombas. As rodas desenhadas acompanham o terreno depois da interpolação, tanto no modo individual como online. Alterações à física partilhada exigem voltar a publicar o servidor no Render.

## Código

- `src/game/jeep.ts`: modelo e materiais.
- `src/game/vehicles.ts`: chassis partilhado e catálogo visual dos quinze modelos.
- `src/game/vehicle-model.ts`: fábrica de carroçarias, rodas e modo fantasma.
- `src/game/horn-audio.ts`: pitches, vozes, distância e fades das buzinas.
- `src/game/physics.ts`: física, suspensão e comandos.
- `src/game/race-track.ts`: traçado, grelha e colisões do circuito partilhados com o servidor.
- `src/game/race-track-scene.ts`: asfalto, pianos, barreiras, marcações e pórtico da partida.
- `src/game/chassis-shape.ts`: colisor do chassis com extremidades inferiores chanfradas.
- `src/game/terrain-vehicle.ts`: contactos dos pneus com largura e contorno.
- `src/game/wheel-terrain.ts`: ajuste visual das rodas ao terreno após interpolação.
- `src/game/terrain.ts`: grelha do relevo partilhada pelo desenho e pelas colisões.
- `src/game/orbit-camera.ts`: arrasto, orientação e limites da câmara livre.
- `src/game/scene.ts`: chão, luz, sombras, câmara e renderização.
- `src/components/driving-scene.tsx`: ecrã e controlos táteis/teclado.
- `src/components/vehicle-garage.tsx`: comparação e escolha dos veículos para teste.

## Verificação

```sh
npm run lint
npm run typecheck
npm run test:physics
npm run test:challenge
npm run test:audio
npm run test:interface
npm run test:controls
npm run test:auth
npm run test:database
npm run test:multiplayer
npm run test:competition
npm run test:tournament
npm run test:tournament:online
npm run test:prediction
npm run test:prediction:online
npm run test:economy
npm run test:economy:online
npm run test:garage
npm run test:reconnection
npx expo export --platform web
```

O lint usa diretamente ESLint com a configuração oficial do Expo, porque o comando `expo lint` deste SDK falha ao detetar a instalação local do ESLint neste ambiente.
### Rota dos Cumes (novo mapa a solo)

No seletor de percurso do menu principal, escolhe **Rota dos Cumes**. São cerca de 1 560 m por volta, três voltas (4,68 km) e 9 checkpoints ordenados por volta (27 no total). A pista tem 20 m de largura, quatro curvas largas, seis saltos com retas de aceleração e descidas longas, dois montes e paisagem própria. As rampas têm alturas de 6,5 a 8,5 m e usam os mesmos heightfields para a colisão, o relevo visível, a suspensão e a câmara. As marcações amarelas anunciam os saltos. Durante a prova, mantém-se a física natural em pitch e roll, incluindo a inércia ao largar Q/E. Uma rampa simétrica amortece pequenos rolls involuntários; declives laterais, apoio desigual e impactos laterais permitem a inclinação e o capotamento físicos. A direção horizontal só muda com o controlo de direção no chão, não por causa da aterragem. Os três veículos têm a mesma suspensão de maior curso e amortecimento de compressão/retorno reforçado. Na aterragem a suspensão absorve o impacto, a inclinação continua física e o ressalto excessivo é limitado apenas após uma descida real. Usa Q/E no teclado ou os botões de rotação no ar; renascer no último checkpoint não soma segundos, mas perde a distância percorrida; antes do primeiro checkpoint regressa à partida. Os recordes são separados por percurso e veículo nesta sessão. O modo online continua a utilizar o circuito anterior. A paisagem tem quatro tipos de árvore de aproximadamente 10–18 m, com troncos, raízes, ramificação e copas de geometria procedural detalhada. As árvores próximas usam high poly com normais suaves e GPU instancing; as distantes usam LOD mais económico (que também fornece a geometria para sombras baked). A paisagem inclui ainda relva baixa, ervas secas/douradas, gramíneas altas com espigas, fetos, arbustos, urze e flores silvestres em manchas procedurais. Os tufos 3D usam instancing com seleção por distância e menor densidade em gráficos reduzidos, mantendo a pista e as rampas livres. Há também três famílias de rochas com geometria deslocada por ruído, relevo procedural nos prados, quatro troços de terra e poças rasas com margens de asfalto/terra molhada, material de água dielétrico (IOR 1,333), mapas procedurais de rugosidade e normais, e reflexo planar partilhado com Fresnel e neblina. As variações de superfície são visuais; as colisões e o perfil dos saltos mantêm-se.

`npm run test:stunt-course` verifica as três voltas por checkpoints, as alturas reais das colisões, a capacidade dos três veículos saltarem e um flip controlado com aterragem direita. Acrescenta `-- --lap` para correr também o teste físico de uma volta inteira.

O teste test:stunt-landing verifica quedas, compressão, rotação natural em declive lateral, estabilidade de direção e 12 saltos normais.

Na Rota dos Cumes, cada roda com contacto real no terreno emite poeira/grãos nos troços de terra e salpicos balísticos dentro do contorno exato das poças. O pool de partículas é limitado e partilhado num único draw call, usa fog e é excluído da máscara emissiva. Os gráficos reduzidos diminuem a taxa de emissão. Sem alteração à física do veículo.
O teste test:stunt-particles verifica as superfícies, os contactos, a duração, os limites de memória e uma passagem física por terra, poça e salto.

A Rota dos Cumes usa um perfil de céu limpo próprio, com HDRI e luz ambiente azulada, menor densidade de fog (0,00125 normal/0,00185 reduzida) e névoa volumétrica mais leve. A câmara alcança 1 550 m (1 150 m reduzidos); a vegetação distante mantém visibilidade com uma camada de menor densidade. Ao sair do mapa regressa a atmosfera original da Serra. O vale aberto contém seis montes arredondados de 24 a 37 m, com relevo procedural em três níveis de detalhe (88×32, 44×16 e 22×8). Duas cordilheiras espaçadas de 16 cumes gigantes encontram-se no horizonte, com prados elevados, bosques e rochedos distantes. O LOD troca apenas a geometria decorativa; o circuito e a física permanecem iguais.

### Frustum culling por setores

O módulo spatial-culling.ts divide as superfícies e os lotes de árvores, vegetação e rochas em setores de 96–192 m, com volumes de bounding sphere independentes. Preserva triângulos, UVs, normais, materiais e instâncias; apenas o renderizador exclui setores fora da câmara de cada passe (incluindo os reflexos). As fontes dos LOD continuam a selecionar a mesma vegetação por distância, e os setores retêm os volumes completos para evitar desaparecimentos em mudanças de LOD. O baked lighting conserva todos os casters, incluindo os que estão fora da câmara. Aplica-se também ao circuito multiplayer e ao fallback sem GPU instancing; colisões, carros, pickups, estado multiplayer, servidor e protocolo não são alterados. O teste test:culling verifica as duas direções de câmara, preservação da geometria e luz e estima a redução de triângulos selecionados pelo frustum (não constitui teste de FPS).

### Occlusion culling conservador

O módulo occlusion-culling.ts deriva volumes internos ao relevo opaco, calculando a cobertura e altura mínima exatas das células da malha. Projeta os volumes numa grelha de profundidade 64×36 e omite apenas setores decorativos totalmente tapados, usando a profundidade mais afastada do oclusor e a mais próxima do setor, com margem de segurança. Volumes incompletos, setores parcialmente visíveis e câmaras dentro de montanhas ficam visíveis por segurança. O resultado é recalculado para a câmara atual, sem readback ou queries WebGL2; os reflexos continuam a ver os setores ocultos da câmara principal. Carros, checkpoints, recompensas, sombras de objetos dinâmicos, colisões e estado multiplayer não são alterados. Em terreno aberto o ganho pode ser pequeno; o teste test:occlusion verifica a conservação da visibilidade e amostra posições reais para estimar triângulos evitados, sem afirmar ganhos de FPS.


### Dynamic Resolution Scaling

O módulo dynamic-resolution.ts usa o intervalo real entre frames, separado do delta limitado da física. A resolução do cenário reduz-se por etapas de 100%, 90%, 80%, 70% e 60% quando existem quedas sustentadas de desempenho, voltando a subir mais lentamente quando os frames estabilizam. A janela de medição, histerese e tempo de recuperação evitam oscilações; pausas/suspensões não penalizam a qualidade. O viewport 3D reduz-se dentro do framebuffer nativo, e a cópia final existente de motion blur/color grading amplia a imagem por filtragem linear, sem alterar o HUD, o GLView, a câmara, a física ou as mensagens multiplayer. Em gráficos reduzidos usa-se apenas o upscale, sem blur nem grading. As dimensões dos efeitos e das partículas acompanham o viewport. Se a cópia GPU falhar, o mesmo frame é redesenhado a 100% e o DRS desativado nesse contexto. O objetivo é aproximar-se de 60 FPS; não é uma garantia nem uma medição de tempo GPU. O teste test:resolution verifica a adaptação, pausa, nitidez da interface, apresentação e fallback.

### Billboard impostors

O módulo tree-impostor.ts gera um atlas RGBA de 512×256 com oito perspetivas ortográficas da geometria procedural original de cada espécie, recorrendo a rasterização com profundidade e recorte alfa, sem imagens externas. Na Rota dos Cumes, as árvores próximas mantêm a geometria high poly até cerca de 130 m (75 m em gráficos reduzidos), as intermédias utilizam a geometria low poly e as mais distantes são substituídas por quads de dois triângulos, a partir de cerca de 300 m (200 m em gráficos reduzidos), com histerese. Nos bosques exteriores, as árvores próximas mantêm as coníferas 3D até cerca de 320 m (220 m em gráficos reduzidos) e as distantes usam o respetivo atlas. O shader orienta cada quad por instância para a câmara efetiva, seleciona o ângulo adequado e aplica fog/tonemapping; a máscara de profundidade usa o mesmo recorte e orientação. As sombras baked conservam os proxies 3D e a vista refletida tem a sua própria orientação. Os sectores utilizam limites conservadores para todas as rotações. Em dispositivos sem instancing mantém-se o fallback geométrico. O teste test:impostors verifica a cobertura, oito ângulos, memória, LOD, contagem de triângulos e integração espacial.

### Adaptive Shadow Resolution

O módulo adaptive-shadows.ts ajusta apenas o shadow map dinâmico do sol em gráficos normais: 1024×1024, 512×512 e 256×256 (o último reservado a pressão severa). Usa intervalos reais entre frames e histerese mais lenta do que o Dynamic Resolution Scaling, e só recupera detalhe quando o desempenho e a resolução do mundo estão estáveis. Os níveis respeitam a capacidade do dispositivo; as texturas de sombra existentes são efetivamente redimensionadas e as antigas attachments libertadas, sem criar um novo mapa a cada frame. O volume, a distância, a direção, os biases, as sombras baked e os restantes efeitos mantêm-se. Em gráficos reduzidos as sombras dinâmicas continuam desligadas. O teste test:shadows valida as transições, a recuperação e o tamanho real do framebuffer, sem alterar física ou sincronização.

### Dynamic LOD adaptado ao desempenho

O controlador adaptive-lod.ts tem três perfis de detalhe, que só reduzem qualidade perante quebras sustentadas quando a resolução dinâmica e o shadow map já diminuíram (ou quando essas otimizações não estão disponíveis). O primeiro perfil mantém a geometria normal; os outros reduzem os raios de high poly das árvores para 90% e 80%, dos montes high poly para 85% e 70% e do LOD intermédio dos montes para 90% e 80%. As distâncias de billboard impostors de cerca de 300/320 m em gráficos normais nunca são aproximadas por este controlador. A densidade adicional é reduzida somente nos tufos finos e ervas altas distantes, usando uma seleção determinística e aninhada; arbustos, fetos, urze, árvores e a distância máxima de visão são preservados. Mudanças de perfil atualizam os sectores mesmo com a câmara imóvel. A recuperação é mais lenta, após o desempenho e a resolução do cenário estabilizarem; pausas ignoram a medição de FPS. A geometria física, iluminação baked, reflexos, regras e servidor multiplayer não mudam. O teste test:lod valida os perfis e a redução real de triângulos no mesmo ponto de vista.

### Adaptive Post-Processing

O controlador adaptive-post-processing.ts adapta os custos dos efeitos perante quebras persistentes de FPS, depois da resolução dinâmica e das sombras. Em gráficos normais, o perfil completo mantém os buffers originais; os outros dois reduzem o tamanho máximo da máscara de bloom/profundidade (512, 448, 384), do buffer de luz volumétrica e SSAO (384, 288, 224), os passos do ray march (28, 22, 16) e o espelho planar (384×256, 288×192, 192×128). A máscara, a intensidade do bloom, a extensão dos raios, as amostras de SSAO, o aspecto e a frequência dos reflexos, o color grading e o motion blur mantêm-se. O raio de blur do bloom não é aumentado deliberadamente ao reduzir a resolução. O detalhe recupera automaticamente mais devagar, quando a resolução do mundo e a fluidez recuperam; pausas e mudanças de tamanho não contam como pressão. O modo reduzido mantém os efeitos já desligados. Os testes test:post validam a adaptação, os tamanhos e a libertação de buffers, sem alterar a física nem a rede.


### Texture Atlasing

Nos dispositivos WebGL 2, os nove materiais procedurais de 128×128 passam a usar um único atlas RGBA8 de 512×512. Os canais guardam albedo cinzento em espaço linear, roughness e os dois componentes do normal map tangencial; Z é reconstruído no shader. Assim uma amostra substitui as três leituras PBR originais. Cada material tem uma região independente, com margens periódicas de 16 píxeis e mipmaps construídos separadamente; as derivadas das UVs contínuas conservam a repetição, o filtro e a base tangencial. Nos níveis mais distantes, a amostra converge para a média do próprio material, evitando contaminação entre regiões. A intensidade do material, UVs naturais, baked lighting, sombras e reflexos são preservados; a água conserva os seus mapas especializados. WebGL 1 conserva os mapas separados. O atlas reduz as alocações e leituras das texturas dos materiais, não o número de draw calls por si só. O teste test:atlas valida a geração, margens, canais, compatibilidade e fallback.


### Renascimento e modo fantasma

Capotar de forma sustentada contra o chão (0,4 s com o carro apoiado no tejadilho ou lado, sem rotação rápida) ou cair fora do mundo provoca renascimento. Um flip no ar ou um contacto breve durante a aterragem não é considerado morte. Os desafios locais e as rondas online voltam ao último checkpoint válido, sem somar segundos ao cronómetro; a corrida continua a contar o tempo normal. Antes do primeiro checkpoint volta à partida. R permite renascer manualmente. Durante 180 passos de física a 60 Hz (3 s), os materiais passam de 25% para 100% de opacidade, sem sombra opaca nem máscara de bloom do carro; a colisão entre veículos e os raios de suspensão contra veículos ficam desativados enquanto a colisão com terreno e barreiras se mantém. No multiplayer o servidor determina a morte, o destino e o temporizador; o estado é replicado para a previsão local e os adversários. Mantém-se o limite de dez renascimentos por ronda online definido na base de dados. A versão de rede é 22: atualizar cliente e servidor em conjunto. O teste test:respawn cobre os onze carros, flips no ar, contactos Cannon, previsões e dois clientes Colyseus com o servidor local.


### Teddy Turbo

O carrinho de compras é um modelo high-poly em cart-model.ts: cesto de 121 barras metálicas reais, chassis tubular, rodas e garfos, banco infantil, urso de peluche com deslocamento por ruído, focinho, olhos, orelhas, costuras e gravata, e faróis emissores nas duas extremidades. Os materiais utilizam os mapas procedurais de metal e microgrão, roughness e normal maps, através do mesmo atlas PBR. Os detalhes pequenos têm subdivisões proporcionais ao seu tamanho; a geometria indexada é agrupada por material em 20 batches (cerca de 145 mil triângulos incluindo as quatro rodas). O modelo participa nos efeitos de cena existentes, incluindo bloom seletivo, iluminação/sombras, reflexão, neblina e pós-processamento; a reposição fantasma modifica a opacidade dos materiais e luzes. O chassis físico, desempenho, sons e combustível são os mesmos dos restantes, sem novos colisores cosméticos. A garagem usa cart.png, renderizado diretamente da geometria procedural. O teste test:cart valida a geometria, dimensões, atlas, faróis, sombras e modo fantasma; test:vehicles comprova igualdade física.

Para publicar o multiplayer, aplicar primeiro a migração aditiva 20261229000100_vehicle_catalog.sql (testada em PostgreSQL/PGlite), depois publicar cliente e servidor com protocolo 14. A nova tabela permite acrescentar carroçarias futuras por migração INSERT sem alterar quatro constraints. Os resultados antigos e níveis históricos mantêm-se. A migração no Supabase real não foi executada.

### Expresso a Vapor

Locomotiva high-poly de inspiração clássica: caldeira e caixa de fumo torneadas, chaminé oca, domos de latão, 76 rebites reais, tanques laterais, cabina com janelas abertas, tejadilho curvo, para-choques, limpa-trilhos, rodas de raios e faróis. Os materiais usam o atlas PBR, roughness e normal maps, brilho seletivo e as sombras existentes. Geometria indexada agrupada por material; rodas, física e modo fantasma mantêm o comportamento comum. A imagem steam.png é renderizada a partir do próprio modelo. A migração incremental 20261229000200_steam_catalog.sql integra o ID steam sem alterar resultados antigos. Atualizar cliente e servidor em conjunto para a versão de rede 22. O teste test:steam valida a geometria, texturas, luzes e escala.

### Resgate 112

Ambulância de teto alto com superfícies indexadas curvas, cavas das rodas, para-brisas e limpa-vidros, portas, janelas, retrovisores, grelha, jantes, faixas de alta visibilidade e inscrições geométricas na frente e laterais. O piso fecha as cavas e o chassis inclui longarinas, proteção do motor, depósito, componentes do escape e reforços. As 12 lentes azuis partilham dois materiais emissores de brilho alternado suave, atualizados antes da reflexão e da máscara de bloom; no modo reduzido permanecem fixas, sem flashes nem luzes dinâmicas adicionais. Usa o mesmo atlas PBR, mapas normais/roughness e modo fantasma. A geometria renderizada tem cerca de 159 mil triângulos em 22 batches com as quatro rodas. A migração incremental 20261229000300_ambulance_catalog.sql acrescenta o ID ambulance, sem alteração de resultados antigos. A versão de rede é 22; cliente e servidor devem ser atualizados em conjunto. O teste test:ambulance valida escala, geometria, materiais, luzes e modo fantasma.

### Maré Roadster

Descapotável de dois lugares com superfícies curvas indexadas, pintura azul metalizada personalizável, cockpit aberto, bancos e costuras em pele bege, painel de instrumentos, volante, consola, retrovisores, para-brisas transparente e aros de segurança, jantes de raios duplos com discos e pneus. Piso fechado, cavas das rodas, longarinas e escape visíveis nos flips. O vidro preserva a opacidade original durante e após o modo fantasma e não lança sombra opaca. Os faróis e materiais participam no atlas PBR, sombras, bloom e reflexo já existentes. Cerca de 194 mil triângulos agrupados em 33 batches com as quatro rodas. A migração incremental 20261229000400_roadster_catalog.sql acrescenta o ID roadster, preservando resultados antigos. Rede 26 requer atualização conjunta de cliente e servidor. O teste test:roadster valida piso fechado, cabina realmente aberta, texturas, transparência, faróis, tamanho e modo fantasma.

### Elétrico da Ribeira

Modelo inspirado nos antigos elétricos do Porto, com pintura amarela, frisos creme, letreiros 1 PORTO e 182, janelas transparentes com caixilharia de madeira, bancos de ripas, corrimões, plataformas de condução, campainha, tejadilho curvo e coletor de corrente recolhido. Piso fechado, cavas das rodas, longarinas e caixas do motor decorativas visíveis durante os flips. Cerca de 174 mil triângulos agrupados em 30 batches, incluindo as quatro rodas. Materiais PBR, iluminação, faróis, travões, vidro e modo fantasma mantêm a integração dos restantes modelos. A migração incremental 20261229000500_tram_catalog.sql acrescenta o ID tram sem modificar resultados antigos. Rede 26 requer atualização conjunta de cliente e servidor. O teste test:tram valida o piso fechado, janelas efetivas, escala, mapas, luzes e transparência.

### Carroça da Aldeia

Carroça de madeira com tábuas sólidas, veios procedurais em cores de vértice, banco do condutor, ferragens, molas de lâminas decorativas, rodas de raios, caixa de carga com barril de aduelas, saco e corda, piso fechado, faróis de lanterna dianteiros e traseiros. Os materiais de madeira reutilizam o atlas PBR para a microtextura e mapas de roughness e normal, mantendo as cores de vértice do grão. A geometria tem cerca de 185 mil triângulos em 31 batches incluindo as quatro rodas. A migração incremental 20261229000600_wagon_catalog.sql acrescenta o ID wagon sem alterar resultados antigos. Rede 26 requer atualização conjunta de cliente e servidor. O teste test:wagon valida o piso, a geometria e o grão da madeira, mapas, tamanho, faróis e modo fantasma.

### Falcão R

Moto desportiva high-poly com depósito, carenagem, motor fechado, banco, quadro, escape duplo, guiador, retrovisores, para-brisas transparente, jantes e faróis. Só duas rodas são desenhadas: a posição de cada uma é o ponto médio do par físico do respetivo eixo e a rotação vem da roda esquerda; a suspensão visual e guarda-lamas acompanham esses centros. Os quatro pontos da física, massa, dimensões de colisão e desempenho permanecem idênticos aos restantes modelos; não há vantagem competitiva. Terra e água usam os contactos físicos projetados para o centro das rodas visíveis, sem alterar a simulação. Em multiplayer a mesma projeção aplica-se a snapshots interpolados e preditos. Cerca de 121 mil triângulos em 24 batches; mapa normal e roughness partilhados, sombra, bloom, reflexos, faróis e modo fantasma. A migração incremental 20261229000700_bike_catalog.sql acrescenta o ID bike sem alterar dados antigos. Rede 26 requer atualização conjunta de cliente e servidor. O teste test:bike valida a geometria, as duas rodas visuais, suspensão em diferentes poses, luzes e transparência.

### Atlântico GT

Lancha high-poly com casco em V fechado, proa afilada, convés de teca, corrimões metálicos, bancos, consola do piloto, vidro transparente, motor fora de borda e hélice decorativa. Os faróis dianteiros e traseiros usam a iluminação comum, mantendo o atlas PBR, roughness, normal maps, reflexos, sombras e modo fantasma. Tem cerca de 175 mil triângulos em 28 batches incluindo as quatro rodas. As quatro rodas e o volume de colisão são os comuns: não há flutuação ou propulsão adicional. A migração incremental 20261229000800_boat_catalog.sql acrescenta o ID boat sem alterar resultados antigos. Rede 26 requer atualização conjunta de cliente e servidor. O teste test:boat valida o casco fechado, cabine aberta, dimensões, materiais, vidro, faróis e modo fantasma.

### Apex F1

Monolugar inspirado na Fórmula 1, com monocoque fechado, cockpit aberto, volante, halo, entradas de ar, sidepods, asas dianteira e traseira de vários elementos, difusor e rodas slick. Os vinte tirantes da suspensão visual usam um só mesh indexado com atributos dinâmicos e acompanham as posições das rodas, incluindo viragens, saltos e snapshots multiplayer. As asas não criam downforce; a física, potência, massa, pneus e colisores são os comuns. Cerca de 160 mil triângulos em 30 batches, incluindo as quatro rodas e o conjunto articulado. Materiais PBR, mapas partilhados, faróis, travões, sombras e modo fantasma mantêm a integração existente. A migração incremental 20261229000900_formula_catalog.sql acrescenta o ID formula sem alterar resultados antigos. Rede 26 requer atualização conjunta de cliente e servidor. O teste test:formula valida piso, cockpit aberto, articulação da suspensão e materiais.


### Atlas Sport

SUV high-poly (185 mil triângulos em 26 batches) com carroçaria esculpida, cavas das rodas, quatro portas, tejadilho panorâmico, barras de tejadilho, grelha, jantes e faróis LED. O piso fechado e os materiais PBR reutilizam a iluminação, atlas e modo fantasma existentes. A física permanece comum. A migração incremental 20261229001000_suv_catalog.sql acrescenta o ID suv; cliente e servidor usam protocolo 26.


### Phantom GT

Coupé high-poly preto metalizado (195 mil triângulos, 26 batches), capot longo, grelha oval, faróis redondos, fastback, vidros escurecidos, frisos cromados, jantes de múltiplos raios e escape duplo. Piso fechado, cavas das rodas e materiais PBR usam a iluminação, atlas e modo fantasma existentes. Todos os componentes são cosméticos: física, combustível e desempenho comuns. A migração incremental 20261229001100_spy_catalog.sql acrescenta o ID spy; cliente e servidor usam protocolo 26.


### Titan Cab

Trator europeu high-poly (210 mil triângulos, 24 batches) de cabine avançada, grelha, retrovisores, degraus, depósitos, chassis fechado, guarda-lamas e quinta roda com entalhe real. Materiais PBR, mapas, faróis, travões, sombras e modo fantasma existentes. Todos os componentes são cosméticos: física, combustível e desempenho comuns. A migração incremental 20261229001200_truck_catalog.sql acrescenta o ID truck; cliente e servidor usam protocolo 26.


### Patrulha Azul

Carro-patrulha high-poly (175 mil triângulos, 29 batches) branco e azul inspirado nos portugueses, quatro portas, letreiros geométricos, faixas, faróis LED e barra de emergência com doze segmentos em dois materiais emissores. A alternância suave usa a animação existente, com luminância constante no modo reduzido. Piso fechado, cavas das rodas, mapas PBR e modo fantasma existentes. A física permanece comum. A migração incremental 20261229001300_police_catalog.sql acrescenta o ID police; cliente e servidor usam protocolo 26.


### Cidade Néon

Percurso local noturno de **2,132 km por volta**, com três voltas (6,40 km), oito curvas de transição progressiva (raio de implantação de 36 m), onze checkpoints por volta e seis rampas físicas. Os cruzamentos são ruas reais e as saídas que não pertencem ao percurso têm barreiras visíveis com colisão. Os 120 edifícios detalhados têm colisores com a mesma implantação; os 48 volumes distantes compõem o horizonte. Passeios alargados com limites curvos, 176 árvores de outono, folhas caídas, 31 esplanadas com guarda-sóis e luz quente, 172 caixotes, 58 semáforos de três lentes, passadeiras, lojas, janelas, 426 candeeiros e 100 letreiros dão continuidade ao ambiente urbano. As rampas usam 94 tiles Cannon com as mesmas alturas interpoladas para pneus, câmara e geometria. Q/E e os controlos táteis permitem flips; o renascimento continua sem penalização e com três segundos em modo fantasma.

O mapa reutiliza o atlas PBR, texturas procedurais, sombras, bloom seletivo, SSAO, color grading, motion blur, DRS e as resoluções adaptativas existentes. O nevoeiro exponencial recupera as densidades originais de 0,0075 (normal) e 0,0115 (reduzida), com um tom azul-escuro noturno e sem reduzir a distância da câmara. Um HDRI noturno substitui o ambiente solar, e um lightmap de 512² pré-calcula os pontos de luz dos candeeiros e néon com AO de contacto. Cinco luzes reais próximas (incluindo esplanadas) e dois faróis direcionais iluminam o carro e o pavimento; no modo reduzido ficam até duas luzes próximas e um farol. Os candeeiros têm raio de seleção de 115 m (antes 35 m), alcance físico de 64 m, previsão de movimento, histerese e transições graduais: cada luz se apaga suavemente antes de mudar de candeeiro, mantendo os limites de cinco/dois. As superfícies emissivas mantêm-se visíveis no mobile até 440 m sem aumentar o raio dos restantes objetos. O teste `node scripts/check-city-light-pool.cjs` mede a continuidade de iluminação ao longo do percurso, confirma reutilização a intensidade zero e o limite de luzes. As fachadas usam instancing, planos de janelas e sectores com frustum/occlusion culling, mantendo as colisões independentes. O piso molhado reflete os edifícios, carros e néons através da câmara planar partilhada: uma máscara de 512² cobre as ruas e as curvas planas, com transição suave antes das rampas, Fresnel e distorção da chuva. A resolução e frequência do espelho adaptam-se ao desempenho; em gráficos reduzidos ficam os materiais PBR. O fog exponencial azul-noturno mantém a densidade original e ganha, no modo normal, uma névoa volumétrica baixa colorida pelo lightmap dos candeeiros e néons, no mesmo passe de SSAO (sem luz solar artificial). Nove materiais PBR urbanos gerados por código têm mapas de cor, roughness e normal: asfalto molhado com manchas e agregado, lajetas, granito, tijolo, pedra, painéis, reboco, tinta rodoviária e aço escovado. Usam um atlas urbano separado de 512² com mipmaps e margens periódicas, UVs em metros (também nas instâncias), e mapas individuais no fallback WebGL1. Os perfis diurnos regressam ao sair do nível. A chuva usa um único lote de 7 200 partículas GPU (2 400 no modo reduzido), com vértices estáticos e simulação analítica no shader: queda, vento, reciclagem e orientação para a câmara. A densidade acompanha o LOD adaptativo (5 400/4 000); a luz dos néons e candeeiros vem do lightmap existente. Há teste de profundidade e fog, sem interferir na máscara de bloom, SSAO ou física.

Abre Cidade Néon no seletor de percurso ou em `/play?car=police&course=city`. `npm run test:city -- --lap` verifica colisões, altura física, seis rampas, checkpoints em três voltas, uma volta conduzida pela física, cenário e limites de luzes. Mantém-se um percurso a solo: o circuito multiplayer público não foi alterado.


### Otimização móvel da Rota dos Cumes
No Expo Go, a Rota dos Cumes usa árvores LOD variado de baixo custo e impostores, plantas com menos segmentos mas as mesmas posições, agrupamento espacial maior e matrizes estáticas. Mantém as distâncias de vegetação já usadas no perfil móvel, as montanhas distantes, o terreno, as poças e a iluminação baked. O teste de oclusão em grelha CPU é omitido neste perfil; frustum culling e teste de profundidade continuam ativos. O desktop conserva a geometria de maior detalhe e a oclusão CPU. Em 32 pontos da pista, o teste `node scripts/check-mobile-cumes.cjs` compara a geometria selecionada: cerca de 384 para 174 chamadas por pose e 393 mil para 262 mil triângulos de cenário em média. Não é uma medição de FPS do telemóvel.

### Vale Dourado
Terceiro mapa a solo: 2,028 km por volta (6,085 km no total), três voltas, nove checkpoints por volta, três pequenas rampas de encosta e uma ponte metálica aberta com um vão físico de 24 m. As duas estradas seguem curvas contínuas pelas margens do rio, cerca de 28 m acima da água. A ponte de regresso é contínua e tem pilares de betão. Os 207 heightfields de 2 m por amostra têm a mesma geometria da estrada; o tabuleiro usa segmentos de colisão sólidos independentes, sem piso invisível no vão. Não cruzar a ponte ou cair no rio devolve o carro ao último checkpoint, sem penalização de tempo e com 3 s em modo fantasma. O pôr do sol usa um perfil HDRI próprio, luz direcional e névoa quente, materiais PBR procedurais, baked AO/sol, um rio sinuoso com ondulação de shader e reflexos planares em PC. Os carvalhos, bétulas, choupos e pinheiros usam folhagem outonal; existem mais de 1 200 grupos de flores silvestres, além de urze, fetos, ervas, arbustos, rochas e folhas caídas. O perfil móvel reutiliza árvores de baixo custo e impostores, plantas simplificadas, instancing, setores maiores, matrizes estáticas e o render target adaptativo; a água conserva a ondulação sem um segundo passe de reflexão. A física, câmara estável e FOV dinâmico são comuns aos percursos.
Testes: `node scripts/check-valley-course.cjs --lap` verifica as colisões, a abertura real, os checkpoints, saltos com três carroçarias e uma volta conduzida na simulação; `node scripts/check-valley-visuals.cjs` verifica os materiais, o HDRI e a geometria visível nos dois perfis. Não é uma medição de FPS do Expo Go.

### Circuito Lunar
Quarto mapa a solo, com 2,286 km por volta (6,86 km em três voltas), oito checkpoints ordenados por volta, três rampas naturais, 113 crateras, centenas de rochas procedurais e oito obstáculos rochosos no caminho. A pista não tem asfalto nem guardas metálicas: o regolito compactado e as marcas claras interrompidas, setas e balizas de checkpoint indicam o percurso entre os rebordos elevados das crateras. A mesma malha de 196 heightfields representa o terreno e os rebordos físicos; 107 rochedos têm colisores convexos de 80 faces partilhados com a geometria visível. O céu apresenta estrelas e uma Terra procedural com continentes, oceanos, gelo, nuvens e iluminação solar, sem nevoeiro atmosférico. O pó cinzento lançado pelas rodas segue uma trajetória balística com gravidade reduzida. A gravidade arcade lunar é 5,2 m/s², diferente dos mapas terrestres (9,81 m/s²), mas comum a todas as carroçarias. Mantém FOV dinâmico, câmara estável, renascimento sem penalização e modo fantasma. Em mobile as rochas usam o casco de 80 faces, os setores estáticos têm matrizes congeladas e o render target continua adaptativo. O teste `node scripts/check-moon-course.cjs --lap` verifica colisões, crateras, a gravidade, flips e a volta completa; `node scripts/check-moon-visuals.cjs` verifica céu, Terra, poeira, geometria e contagens de desenho. Sem validação de FPS num iPhone físico.

### Otimização mobile do Vale Dourado e Circuito Lunar
No telemóvel, o terreno afastado usa simplificação estática com erro de altura limitado e perímetros comuns às malhas vizinhas, sem transições dependentes da câmara. A faixa jogável, as rampas, os rebordos físicos e os obstáculos mantêm a malha exata. No Vale, as mesmas árvores, flores e ervas utilizam geometria mais económica e menos lotes; o rio mantém o shader de ondulação com uma grelha mais leve. Ambos os mapas desenham o céu depois da geometria opaca em native, para evitar sombrear píxeis ocultos pelo terreno. Os dois usam também a filtragem conservadora de pares de colisão de heightfields, mantendo todos os contactos possíveis e o solver a 60 Hz. Após testes no iPhone, a simulação das duas pistas usa uma sweep de colisão que evita pares estáticos, limites individuais para os segmentos das guardas, lookup numérico das alturas e rejeição conservadora de amostras de pneu que não podem produzir um contacto mais próximo. As amostras potencialmente relevantes continuam a ser lançadas pelo raycast exato de Cannon; nenhuma redução de frequência de simulação ou de precisão. O perfil PC não perde detalhe visual. `node scripts/check-mobile-new-courses.cjs` verifica as costuras, a equivalência do terreno jogável, colisões e estados de suspensão em 1 800 passos por mapa. As contagens de geometria obtidas no PC não substituem a medição de FPS no Expo Go.

### Texturas procedurais nos novos mapas
O Vale Dourado e o Circuito Lunar utilizam nove materiais PBR específicos, gerados com ruído periódico determinístico: solo outonal, rocha estratificada, saibro, asfalto seco, betão poroso, aço envelhecido, regolito, basalto lunar e pintura desgastada. O albedo, roughness e normal map são compactados num atlas 512×512 RGBA com mipmaps independentes e uma única amostra por superfície em WebGL2; no WebGL1 existem mapas separados. A projeção métrica nos objetos instanciados evita esticar a textura nas estruturas e rochas. A geometria, colisores, marcas e perfis mobile não mudam. O rio conserva o seu material procedural de água. `node scripts/check-course-surfaces.cjs` verifica repetição sem costuras, determinismo, mapa compacto, fallback e libertação de texturas.

### Câmara estável durante flips
Nas vistas de perseguição, a câmara segue a direção horizontal controlada pela direção do veículo na Rota dos Cumes, na Cidade Néon, no Vale Dourado e no Circuito Lunar, sem herdar o pitch ou roll do chassis. No circuito online mantém a última direção válida durante saltos ou capotamentos e retoma suavemente após recuperar apoio. O modo Livre, a altura da câmara, a física e o FOV dinâmico são preservados.

### FOV dinâmico
A câmara de perseguição parte de 54 graus e abre suavemente até 68 graus com a velocidade horizontal, podendo chegar a 71 graus durante acelerações. Ao travar, regressa de forma contínua; a câmara livre mantém o FOV fixo. O efeito usa apenas a matriz de projeção, sem novos passes gráficos nem alterações à física. O painel de diagnóstico mostra o FOV atual.


### Carregamento dos níveis
Os quatro mapas a solo são inicializados diretamente, sem construir a arena antiga, as respetivas colisões ou o segundo HDRI. A arena é criada apenas quando se entra no modo que a utiliza. O perfil mobile não aloca reflexos planares, bloom de múltiplos passes ou motion blur do PC: conserva o render target e o glow mobile já existentes. Ao repetir o mesmo percurso na mesma cena, só a corrida e a física são reinicializadas; a geometria, as texturas e a iluminação permanecem carregadas. Vale Dourado e Circuito Lunar retêm geometria estática em CPU numa cache LRU de até 16 MiB, reutilizável depois de sair do nível. As texturas conservam exatamente os mesmos píxeis através de reutilização do albedo, menos alocações e cache do céu. A pesquisa de altura continua exata, com as janelas de segmentos do percurso pré-indexadas e exclusão conservadora de células distantes. `node scripts/check-level-loading.cjs` testa a equivalência e a independência da cache; os testes de colisão e de geometria jogável mantêm-se aplicáveis.


### Terrenos pré-calculados (mobile)
Os quatro mapas possuem recursos ZIP independentes em `assets/terrain`. O Expo Go descarrega para a sua cache apenas o mapa escolhido e lê os seus dados binários; posições, normais, cores, índices e grupos de materiais são conservados sem quantização. O Vale Dourado e o Circuito Lunar incluem também as alturas de colisão em Float64; os Cumes incluem a grelha de altura da vegetação e os vários LOD das montanhas. A Cidade Néon inclui ruas, passeios, rampas e fitas rodoviárias. A física, materiais, luzes e objetos interativos continuam a ser criados pelo código existente. No PC mantém-se o percurso procedural de maior detalhe; se um recurso móvel não puder ser lido, também se recorre à geração procedural. Depois de alterar a forma, cores ou subdivisões dos terrenos, executar `npm run bake:terrain` e incluir os ZIP no commit. `npm run test:terrain-bake` regenera os dados em memória e compara os recursos, toda a geometria carregada e as alturas de colisão com a versão procedural, sem alterar ficheiros.


### Asset streaming (mobile)
Depois de `npm run bake:terrain`, cada mapa tem um ZIP inicial e vários ZIP de detalhe em setores independentes. O inicial contém toda a malha física, o terreno visível e o horizonte. Nos mapas Vale Dourado e Circuito Lunar, apenas as normais e cores de terreno a mais de 300 m da partida começam com uma representação de baixa precisão, enquanto posições, índices e colisões permanecem exatos. Na Rota dos Cumes, os LOD de montanha distantes começam com o nível inferior; na Cidade Néon, as marcações decorativas a mais de 560 m da partida são carregadas depois (as ruas e a pista estão sempre presentes). O streaming escolhe um setor de cada vez pela posição prevista do carro, lê-o da cache local do Expo e repõe uma malha por frame. Se o jogador trocar de mapa, as leituras antigas não podem alterar a nova cena; uma falha de descarga mantém o cenário base jogável. O desktop conserva o perfil procedural completo. `npm run test:streaming` compara todas as malhas depois do streaming com as originais e verifica as alturas de colisão já na entrada. Os ZIP completos originais servem para regenerar e verificar os setores; apenas os ficheiros `-core` e `-detail` são incluídos no bundle móvel.

### Carregamento assíncrono
O carregador divide a inicialização e a construção do mapa em etapas cooperativas (alvo de 8 ms entre pontos de controlo). A interface pode apresentar a etapa actual e cancelar uma corrida antes de a nova cena substituir a anterior. A leitura do ZIP, preparação de geometrias, texturas, vegetação, setores e iluminação usam o mesmo código e sem alterar os dados finais. Esta técnica não cria threads de renderização adicionais; a descompressão individual, a compilação de shaders e algumas operações do motor continuam síncronas. O teste `npm run test:async-loading` compara as geometrias e colisões dos quatro cursos nas versões síncrona e assíncrona e verifica que o event loop avança e que o cancelamento impede trabalho posterior.

### Pré-compilação de shaders
Antes de iniciar uma corrida, o carregador compila os materiais reais da pista, do carro, dos LOD, da atmosfera e das partículas no mesmo contexto WebGL que será usado durante o jogo. O perfil móvel prepara também o bloom e a apresentação do framebuffer; o desktop prepara o reflexo, a máscara de bloom, a composição volumétrica e o pós-processamento. A configuração de luzes, fog, HDRI e destino de renderização é reproduzida para que as variantes do programa sejam reutilizadas. A ligação dos programas e a leitura dos uniforms são antecipadas durante o ecrã de loading. Não é feita qualquer divisão adicional da geometria nem é simulada uma corrida nesta fase. Reiniciar com o mesmo carro reutiliza o cenário; escolher outro carro prepara os seus materiais. O cancelamento não substitui a corrida anterior, e uma falha de preparação deixa disponível o carregamento normal do renderer.

`npm run test:shaders` usa Chromium isolado com renderização WebGL e o perfil móvel para verificar os quatro mapas, a troca de carro e o cancelamento. É necessário Chrome/Chromium instalado (ou indicar CHROME_PATH). O teste confirma que a primeira imagem não cria programas novos na cache. Pode também executar `node scripts/check-shaders.cjs --webgl1` ou `node scripts/check-shaders.cjs --desktop`. Não substitui os testes no telemóvel: a preparação pode acrescentar trabalho ao loading, evita sobretudo a compilação atrasada e não garante menos segundos de carregamento em todos os dispositivos.

### Texture pre-baking
`npm run bake:textures` gera os arquivos por família em `assets/textures` a partir do código procedural original: 81 mapas individuais de cor, roughness e normal, os três atlas de materiais com todos os mipmaps e respetivas médias, água, halo, atmosfera, LUT, máscaras urbanas, HDRI em half-float, Terra e estrelas, e os 13 impostores de árvores em oito ângulos. As variantes compactas de outono têm uma chave própria para evitar reutilizar um impostor de outra geometria. A resolução, dados dos píxeis, normas de cor, filtros e materiais não mudam. A aplicação lê apenas os recursos comuns e os do circuito escolhido, em paralelo com o carregamento do terreno; o Expo guarda os ZIP por hash. O código de geração mantém-se para recursos em falta ou incompatíveis. A conversão PMREM do HDRI e a iluminação baked que depende da geometria continuam no motor gráfico.

Após alterar um gerador de textura, executar `npm run bake:textures` e incluir os ZIP no commit. `npm run test:texture-bake` regenera os píxeis em memória e compara os arquivos, as texturas efetivamente criadas, os mipmaps, os valores HDR e os limites dos impostores sem alterar ficheiros. `npm run test:shaders` usa também os recursos pré-calculados durante a corrida. A duração observada no PC para ler e descomprimir um ZIP já disponível não inclui a primeira transferência de rede nem prevê a duração no iPhone.

### Compressão de assets sem perdas
Os arquivos de terreno em streaming e as texturas pré-calculadas usam uma etapa reversível antes do DEFLATE. Se os canais de uma textura ou os bytes intercalados de um atributo geométrico forem redundantes, o codificador guarda planos separados, constantes ou duplicados e escolhe a previsão por diferença ou XOR quando produz um pacote menor. O descodificador restaura os bytes, incluindo os valores originais Float32, Float64, índices, HDR half-float, normais, cores e mipmaps. Os ZIP originais de terreno completos continuam a servir de referência e não são transferidos para o Expo Go. O carregamento inicial e os setores de detalhe continuam separados e a descodificação dos setores e das texturas cede periodicamente o controlo à interface. Os recursos já existentes no bundle não requerem uma biblioteca nativa adicional.

Comparação dos recursos efetivamente distribuídos (antes e depois da compactação; MB decimais):

| Recurso móvel | Antes | Depois | Redução |
| --- | ---: | ---: | ---: |
| Rota dos Cumes (primeiro ZIP) | 3,76 MB | 2,00 MB | 47% |
| Cidade Néon (primeiro ZIP) | 0,87 MB | 0,21 MB | 76% |
| Vale Dourado (primeiro ZIP) | 3,49 MB | 2,32 MB | 33% |
| Circuito Lunar (primeiro ZIP) | 4,41 MB | 2,81 MB | 36% |
| Texturas e atlas (todos) | 5,18 MB | 4,03 MB | 22% |
| Total de terreno inicial, detalhe e texturas | 21,99 MB | 15,16 MB | 31% |

`npm run bake:terrain` e `npm run bake:textures` regeneram os arquivos. `npm run test:asset-compression` verifica a transformação reversível e a validação de dados; `npm run test:terrain-bake`, `npm run test:streaming` e `npm run test:texture-bake` verificam a igualdade dos dados efetivamente reconstruídos. A redução refere-se aos ficheiros transferidos, não à resolução visual, ao número de polígonos, à memória GPU após descodificação nem a uma garantia de segundos poupados em todos os dispositivos.

### Preloading do percurso
O menu inicia o pré-carregamento da seleção após uma pequena espera de 200 ms, para não disparar trabalhos desnecessários durante mudanças rápidas. A aplicação adianta a leitura/descodificação dos recursos necessários e a construção do mundo físico inativo do carro selecionado; no menu principal também adianta o módulo JavaScript da corrida. Ao iniciar, a operação em curso é reutilizada ou a física preparada é transferida para a cena, sem criar um segundo mundo nem iniciar a contagem decrescente durante o menu. O jogador não precisa de esperar que o estado de pré-carregamento termine para premir Jogar. A renderização e a ligação dos shaders dependentes do contexto GL continuam a acontecer quando a corrida abre.

Só existe um pré-carregamento especulativo de cada vez. Alterar o percurso ou veículo, abandonar o menu ou colocar a app em segundo plano cancela a seleção anterior; leituras já iniciadas podem terminar na cache, mas os recursos de geometria e física deixados sem utilização são libertados. Se Jogar for premido antes de terminar, o carregador real junta-se ao mesmo trabalho em vez de o duplicar. A transferência do menu tem um limite temporal para evitar reter uma física se a navegação não chegar a arrancar. O perfil online mantém o comportamento anterior. O teste `npm run test:preload` verifica a seleção rápida, o cancelamento, a reutilização antes e depois de terminar, a troca de carro e a transferência única de propriedade. `node scripts/check-shaders.cjs --preload` verifica a utilização real da física preparada nos quatro circuitos e a renderização resultante.

### Ecrã de loading
O ecrã de carregamento usa a paleta amarela e escura do Ramp Rivals. A imagem temporária é `assets/menu/loading-placeholder.png`; basta substituir este ficheiro pela arte final (proporção recomendada 16:9). O progresso representa os marcos reais dos recursos, motor, pista, iluminação e shaders, de forma monotónica, e só chega a 100% quando a corrida está pronta. Não é uma estimativa cronometrada do tempo restante nem uma percentagem exata dos bytes transferidos. O mesmo ecrã aparece na entrada e nas mudanças de percurso, com possibilidade de cancelar. `npm run test:loading-progress` verifica os marcos e a conclusão.
