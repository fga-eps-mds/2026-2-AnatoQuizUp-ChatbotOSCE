// O endereco da Gemini vem do ambiente para os testes end-to-end poderem apontar o
// ChatbotOSCE para um servidor falso; fora disso, o padrao e a API do Google.
describe("geminiClient", () => {
  const ambienteOriginal = { ...process.env };

  beforeEach(() => {
    jest.resetModules();
  });

  afterEach(() => {
    process.env = { ...ambienteOriginal };
  });

  // Importa de novo o modulo para o env.ts ler o process.env do teste.
  const carregarCliente = async () =>
    (await import("@/shared/clients/gemini.client")).geminiClient;

  it("usa a API do Google quando GEMINI_BASE_URL nao esta definida", async () => {
    process.env.GEMINI_API_KEY = "chave-teste";
    delete process.env.GEMINI_BASE_URL;

    const cliente = await carregarCliente();

    expect(cliente?.defaults.baseURL).toBe("https://generativelanguage.googleapis.com");
  });

  it("usa GEMINI_BASE_URL quando definida", async () => {
    process.env.GEMINI_API_KEY = "chave-teste";
    process.env.GEMINI_BASE_URL = "http://gemini-fake:8080";

    const cliente = await carregarCliente();

    expect(cliente?.defaults.baseURL).toBe("http://gemini-fake:8080");
  });

  it("recusa GEMINI_BASE_URL que nao e uma URL", async () => {
    process.env.GEMINI_BASE_URL = "nao-e-url";

    await expect(carregarCliente()).rejects.toThrow(/GEMINI_BASE_URL/);
  });
});
