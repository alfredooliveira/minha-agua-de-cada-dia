# 💧 Minha Água De Cada Dia

App Android para estimular e controlar a água que você bebe durante o dia, com **tags NFC** espalhadas pela casa e pelo trabalho.

## O que tem
- **Tags NFC** (NTAG213/215/216): cada local (geladeira, dispensador, trabalho, garrafa de deslocamento…) tem uma quantidade padrão. Encostou o celular desbloqueado na tag, ele registra na hora, vibra e mostra um aviso com **Desfazer** e **Mudar quantidade** (¼, ½, ¾, inteira ou outro valor). O próprio app grava as tags, em **Tags › Gravar**.
- **Sem tag**: botões grandes na tela Hoje (+200 / +500 ml), "Outra quantidade", "Outra bebida", os **widgets** da tela do celular (estreito 4×1 e largo 4×2, com +250 / +500 ml e 🚽 +1) e o botão da notificação de lembrete.
- **Meta**: calculada pelo peso e pela idade (35 ml/kg de 18 a 54 anos, 30 ml/kg de 55 a 65, 25 ml/kg a partir de 66). Muda sozinha no aniversário em que a faixa muda, com aviso. Dá para usar uma meta manual.
- **Ritmo e lembretes**: a meta é distribuída entre a hora de acordar e a hora "meta até". O app confere de meia em meia hora; se você estiver pelo menos um copo atrás, o celular vibra (sem som) e mostra o aviso, a cada 30 minutos, só entre acordar e dormir.
- **Outras bebidas** (café, chá, suco, leite, refrigerante, isotônico, água de coco, água saborizada, cerveja, vinho…): ficam à parte e não contam na meta, exceto a água saborizada. Cada registro sem tag pode ter um **"onde/por quê"**.
- **Prova (opcional)**: foto ou vídeo (até 30 s) em cada registro, pela câmera (marcada como "feita na hora") ou pela galeria. Também dá para anexar pelo aviso da tag.
- **Banheiro**: cada ida registrada por tag NFC no banheiro, pelo botão 🚽 +1 do app ou pelo 🚽 do widget, com sintomas de um toque (urgência, jato fraco/esforço, ardor/dor, sangue), cor da urina (5 tons) e volume opcional. Idas entre a hora de dormir e a de acordar são marcadas como noturnas.
- **Volumes mais usados**: as janelas de água e de banheiro, e o aviso da tag do banheiro, sugerem como botões (★) os volumes que você mais anotou nos últimos 60 dias (urina agrupada de 50 em 50 ml).
- **Banheiro pela localização**: cada banheiro guarda onde fica (aprende ao encostar na tag, ou "📍 Salvar a localização atual"); uma ida sem tag vem com o banheiro mais próximo ou, sem localização recente, o que você costuma usar naquele horário.
- **Diário miccional de 3 dias**: começa no próximo horário de acordar, pede o volume de cada ida e, no fim, oferece o relatório.
- **Crises do cálculo**: cólica (dor 0–10), cálculo expelido, sangue, pronto-socorro, com nota e foto.
- **Relatório para o médico (PDF)**: resumo, gráficos, tabela dia a dia, crises e, em períodos curtos, o registro hora a hora. Sai pela impressão do Android ("Salvar como PDF").
- **Histórico** editável (quantidade, horário, local, motivo, apagar) e **gráficos** de 7 e 30 dias: por dia, por local, por horário, outras bebidas e motivos. Sequência de dias com a meta cumprida.
- **Cópia de segurança**: em Ajustes › Salvar cópia, o arquivo .zip (dados, fotos e vídeos) vai para o Google Drive. Cópias antigas em .json também podem ser restauradas. Aos domingos, às 20h, o app lembra se faz uma semana sem cópia. Restaurar lê o arquivo de volta.
- Os dados ficam só no celular.

## Como sai uma versão nova
Cada envio para `main` faz o GitHub (Actions) compilar o APK e publicar em **Releases** como `v1.N`.
O app consulta a última versão sozinho e mostra, na tela inicial, **"Versão 1.N disponível › Instalar agora"**. A versão nova instala por cima e os dados continuam.

Primeira instalação: abra no celular
https://github.com/alfredooliveira/minha-agua-de-cada-dia/releases/latest/download/MinhaAgua.apk

## Estrutura
- `android/app/src/main/java/br/minhaagua/app/`: `Banco` (dados e regras da meta), `TagActivity` (leitura das tags), `MainActivity` (tela, gravação das tags, cópia, atualização), `Widget`, `Acoes` (botões e conferência de meia em meia hora), `Avisos` (notificações).
- `android/app/src/main/assets/`: as telas (`index.html`, `app.js`, `estilo.css`).
- A chave de assinatura não fica no código: o GitHub a lê dos segredos `CHAVE_APK` (arquivo .jks em base64) e `SENHA_CHAVE`. Ela é sempre a mesma, para cada versão instalar por cima da anterior.
