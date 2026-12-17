# TruckZone

Portal em português para explorar fabricantes de caminhões, com cadastro e login.

## Executar localmente

Requer Node.js 20 ou superior.

```sh
npm install
SESSION_SECRET="chave-local-para-desenvolvimento" npm start
```

Abra `http://localhost:3000`. Os dados são armazenados em `truckzone.db` (ou no caminho definido por `DB_PATH`).

## Publicar no Render

O projeto inclui `render.yaml`, que configura o servidor Node, uma chave de sessão gerada pelo Render e um disco persistente para o banco SQLite. No Render, crie um **Blueprint** a partir do repositório `kaue984/TruckZone` e confirme o serviço definido pelo arquivo. O disco persistente do plano configurado pode ter custo.

O GitHub Pages não executa Node.js nem oferece armazenamento persistente para SQLite; por isso, o site e a API de autenticação precisam ser publicados juntos em um serviço Node como o Render.
