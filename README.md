<div align="center">
  <img src="img/logo_imageup.png" alt="ImageUp" width="120" />

  # ImageUp

  Upscaler de imagem 4x com uma interface web, que exporta direto em DDS pro MTA.

  ![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
  ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
  ![Tailwind](https://img.shields.io/badge/Tailwind-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=white)
  ![Node](https://img.shields.io/badge/Node-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
  [![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)](LICENSE)
</div>

## O que é

Fiz o ImageUp porque precisava subir textura de MTA em resolução maior sem estragar o canal alpha, e o que existia ou não exportava DDS, ou exportava de um jeito que o jogo não lia direito.

É um app web de duas partes, escrito por mim:

- um front em React + TypeScript + Tailwind
- um servidor em Node + Express + TypeScript que roda o upscale, trata o canal alpha, aplica o modo de acabamento e faz a conversão final

## O que ele faz

- Upscale de 4x em uma imagem ou em lote (até 30 de uma vez)
- Sete modelos: ImageUp Padrão, Lite, Alta Fidelidade, Remacri, Ultramix, Ultrasharp e Arte Digital
- Preview rápido com todos os modelos antes de rodar em qualidade cheia, pra você escolher sem esperar o processamento inteiro
- Slider de comparação antes e depois
- Três modos de acabamento: Natural, Nítido e Original
- Saída em PNG, JPG, WEBP ou **DDS** pronto pro MTA
- Imagem com alpha (textura de roupa, decal, HUD) tem o alpha preservado, inclusive quando é a parte que domina a imagem
- Lote baixa tudo junto em um zip

## Stack

**Front:** React 18, TypeScript, Tailwind, Vite
**Back:** Node, Express, TypeScript, sharp (imagem), dxt-js (compressão DDS), multer (upload), archiver (zip)

## Rodar

O upscale em si é feito por um executável de IA que o servidor chama. Coloque o binário e os modelos em `resources/`:

```
resources/win/bin/upscayl-bin.exe
resources/models/<modelo>.bin
resources/models/<modelo>.param
```

Depois:

```bash
cd web
npm install
npm run dev
```

Isso sobe o servidor em `http://localhost:4000` e o front na porta da Vite. Abra o endereço que a Vite imprimir.

## Licença

[MIT](LICENSE)
