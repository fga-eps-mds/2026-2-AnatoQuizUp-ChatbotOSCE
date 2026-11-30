import {
  buscarCenarioOsce,
  CENARIOS_OSCE,
  NOTAS_GLOBAIS,
  type CenarioOsce,
} from "@/shared/constants/cenarios-osce";
import {
  CONFIGURACAO_PADRAO,
  pontuarRubrica,
  type JulgamentoExaminador,
  type JulgamentoItem,
} from "@/shared/utils/pontuacao-osce";

const cenario = buscarCenarioOsce("dor-toracica") as CenarioOsce;

// Monta um julgamento com o mesmo nivel para todos os itens, sobrescrevendo os ids
// citados. A nota global vem separada, como vem da IA.
const julgar = (
  padrao: JulgamentoItem["nivel"],
  { notaGlobal = 2, ...excecoes }: Record<string, JulgamentoItem["nivel"] | number> = {},
): JulgamentoExaminador => ({
  itens: cenario.rubrica.map((item) => ({
    id: item.id,
    nivel: (excecoes[item.id] as JulgamentoItem["nivel"]) ?? padrao,
    justificativa: "",
  })),
  notaGlobal: notaGlobal as number,
  justificativaNotaGlobal: "",
});

describe("pontuarRubrica — checklist", () => {
  it("dá nota cheia quando todos os itens são competentes", () => {
    const resultado = pontuarRubrica(cenario, julgar("competente", { notaGlobal: 4 }));

    expect(resultado.pontuacao).toBe(resultado.pontuacaoMaxima);
    expect(resultado.percentual).toBe(100);
    expect(resultado.nivelChecklist).toBe("excelente");
    expect(resultado.aprovado).toBe(true);
  });

  it("zera quando nada foi realizado", () => {
    const resultado = pontuarRubrica(cenario, julgar("nao_realizado", { notaGlobal: 0 }));

    expect(resultado.pontuacao).toBe(0);
    expect(resultado.nivelChecklist).toBe("insuficiente");
    expect(resultado.aprovado).toBe(false);
  });

  it("vale metade do peso no nível parcial, e zero se o item não tem âncora parcial", () => {
    const { itens } = pontuarRubrica(cenario, julgar("parcial", { notaGlobal: 1 }));

    const comParcial = itens.find((item) => item.permiteParcial);
    const semParcial = itens.find((item) => !item.permiteParcial);

    expect(comParcial?.pontos).toBe((comParcial?.peso ?? 0) / 2);
    expect(semParcial?.pontos).toBe(0);
  });

  it("trata item não julgado pela IA como não realizado", () => {
    const resultado = pontuarRubrica(cenario, {
      itens: [],
      notaGlobal: 0,
      justificativaNotaGlobal: "",
    });

    expect(resultado.pontuacao).toBe(0);
    expect(resultado.itens).toHaveLength(cenario.rubrica.length);
    expect(resultado.itens[0].justificativa).toBe("Não avaliado pelo examinador.");
  });
});

describe("pontuarRubrica — item crítico", () => {
  const critico = cenario.rubrica.find((item) => item.critico)!;

  it("limita o checklist a 'limitrofe' e reprova quando um item crítico não é cumprido", () => {
    const resultado = pontuarRubrica(
      cenario,
      julgar("competente", { [critico.id]: "parcial", notaGlobal: 3 }),
    );

    expect(resultado.percentual).toBeGreaterThan(90);
    expect(resultado.nivelChecklist).toBe("limitrofe");
    expect(resultado.aprovado).toBe(false);
    expect(resultado.itensCriticosNaoCumpridos).toContain(critico.descricao);
  });

  it("não eleva a nota de quem já está abaixo do teto crítico", () => {
    const resultado = pontuarRubrica(cenario, julgar("nao_realizado", { notaGlobal: 0 }));

    expect(resultado.itensCriticosNaoCumpridos.length).toBeGreaterThan(0);
    expect(resultado.nivelChecklist).toBe("insuficiente");
  });
});

describe("pontuarRubrica — nota global e concordância", () => {
  it("traz o rótulo e a âncora da nota global atribuída", () => {
    const resultado = pontuarRubrica(cenario, julgar("competente", { notaGlobal: 3 }));

    expect(resultado.notaGlobal).toBe(3);
    expect(resultado.rotuloNotaGlobal).toBe(NOTAS_GLOBAIS[3].rotulo);
    expect(resultado.ancoraNotaGlobal).toBe(NOTAS_GLOBAIS[3].ancora);
  });

  it("limita nota global fora da escala em vez de propagar lixo da IA", () => {
    expect(pontuarRubrica(cenario, julgar("competente", { notaGlobal: 9 })).notaGlobal).toBe(4);
    expect(pontuarRubrica(cenario, julgar("competente", { notaGlobal: -3 })).notaGlobal).toBe(0);
  });

  it("não sinaliza divergência quando checklist e nota global concordam", () => {
    const resultado = pontuarRubrica(cenario, julgar("competente", { notaGlobal: 4 }));

    expect(resultado.divergente).toBe(false);
  });

  it("sinaliza divergência quando checklist e nota global se afastam 2 pontos", () => {
    // Checklist cheio (equivale a 4 na escala global) contra nota global 1.
    const resultado = pontuarRubrica(cenario, julgar("competente", { notaGlobal: 1 }));

    expect(resultado.divergente).toBe(true);
  });
});

describe("pontuarRubrica — configuração do caso", () => {
  // Quatro itens de peso 1, so o primeiro critico: cada item vale exatos 25%.
  const casoSimples: CenarioOsce = {
    ...cenario,
    rubrica: ["a", "b", "c", "d"].map((id) => ({
      id,
      dominio: "Raciocínio clínico",
      descricao: `Item ${id}`,
      ancoras: { competente: "Fez" },
      peso: 1,
      critico: id === "a",
    })),
  };

  // Cumpre os itens citados e deixa o restante como nao realizado.
  const cumprir = (...cumpridos: string[]): JulgamentoExaminador => ({
    itens: cumpridos.map((id) => ({ id, nivel: "competente", justificativa: "" })),
    notaGlobal: 3,
    justificativaNotaGlobal: "",
  });
  const comCritico = cumprir("a", "b", "c");
  const semCritico = cumprir("b", "c", "d");

  it("usa o padrão quando nenhuma configuração é informada", () => {
    expect(pontuarRubrica(casoSimples, comCritico)).toEqual(
      pontuarRubrica(casoSimples, comCritico, CONFIGURACAO_PADRAO),
    );
  });

  it.each([
    [75, true],
    [76, false],
  ])("com corte de %i%%, 75%% resulta em aprovado = %s", (corteAprovacao, aprovado) => {
    const resultado = pontuarRubrica(casoSimples, comCritico, {
      ...CONFIGURACAO_PADRAO,
      corteAprovacao,
    });

    expect(resultado.percentual).toBe(75);
    expect(resultado.aprovado).toBe(aprovado);
  });

  it.each([
    [{ faixaExcelente: 75, faixaBom: 70, faixaSuficiente: 60, faixaLimitrofe: 50 }, "excelente"],
    [{ faixaExcelente: 90, faixaBom: 80, faixaSuficiente: 60, faixaLimitrofe: 50 }, "suficiente"],
    [{ faixaExcelente: 95, faixaBom: 90, faixaSuficiente: 80, faixaLimitrofe: 70 }, "limitrofe"],
    [{ faixaExcelente: 95, faixaBom: 90, faixaSuficiente: 85, faixaLimitrofe: 80 }, "insuficiente"],
  ])("classifica 75%% pelas faixas do caso (%o)", (faixas, nivel) => {
    const resultado = pontuarRubrica(casoSimples, comCritico, {
      ...CONFIGURACAO_PADRAO,
      ...faixas,
    });

    expect(resultado.nivelChecklist).toBe(nivel);
  });

  it("limita a faixa e reprova quando a regra do item crítico está ligada", () => {
    const resultado = pontuarRubrica(casoSimples, semCritico);

    expect(resultado.nivelChecklist).toBe("limitrofe");
    expect(resultado.aprovado).toBe(false);
  });

  it("não penaliza o item crítico quando a regra está desligada, mas continua listando", () => {
    const resultado = pontuarRubrica(casoSimples, semCritico, {
      ...CONFIGURACAO_PADRAO,
      itemCriticoReprova: false,
    });

    expect(resultado.nivelChecklist).toBe("bom");
    expect(resultado.aprovado).toBe(true);
    expect(resultado.itensCriticosNaoCumpridos).toEqual(["Item a"]);
    expect(resultado.itemCriticoReprova).toBe(false);
  });

  it("leva o comentário do professor para o item do resultado", () => {
    const [primeiro, ...demais] = casoSimples.rubrica;
    const { itens } = pontuarRubrica(
      { ...casoSimples, rubrica: [{ ...primeiro, comentarioFeedback: "Revise" }, ...demais] },
      comCritico,
    );

    expect(itens[0].comentarioFeedback).toBe("Revise");
    expect(itens[1].comentarioFeedback).toBeUndefined();
  });

  it("usa os rótulos da escala global do caso", () => {
    const resultado = pontuarRubrica(casoSimples, comCritico, {
      ...CONFIGURACAO_PADRAO,
      escalaGlobal: ["Zero", "Um", "Dois", "Três", "Quatro"],
    });

    expect(resultado.rotuloNotaGlobal).toBe("Três");
  });

  it("usa os rótulos padrão quando a escala do caso é nula", () => {
    const resultado = pontuarRubrica(casoSimples, comCritico, {
      ...CONFIGURACAO_PADRAO,
      escalaGlobal: null,
    });

    expect(resultado.rotuloNotaGlobal).toBe(NOTAS_GLOBAIS[3].rotulo);
  });
});

describe("integridade das rubricas", () => {
  it.each(CENARIOS_OSCE.map((cenarioOsce) => [cenarioOsce.id, cenarioOsce] as const))(
    "%s tem ids únicos, item crítico e âncoras coerentes",
    (_id, cenarioOsce) => {
      const ids = cenarioOsce.rubrica.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(cenarioOsce.rubrica.some((item) => item.critico)).toBe(true);

      for (const item of cenarioOsce.rubrica) {
        // Ancora de credito cheio e obrigatoria; a de credito parcial e o que
        // distingue item de tres ancoras de item de duas.
        expect(item.ancoras.competente.length).toBeGreaterThan(0);
        expect(item.ancoras.parcial ?? "não-vazio").not.toBe("");
      }
    },
  );
});