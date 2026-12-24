import app from "./app";
const porta = Number(process.env.PORT ?? 3000);
app.listen(porta, () => console.log(`Agente de atendimento rodando em http://localhost:${porta}`));
