import type { AddressInfo } from "net";
import { request, type Server } from "http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hostsDoGuia, registrarSiteGuiaFornecedores } from "../routes/site-guia-fornecedores";

/**
 * O guia público é servido pelo próprio app quando o host é o do guia (acheigrafica.com). Nesse
 * host só a página, o módulo do perfil e a API pública do guia respondem; o sistema interno não.
 * Nos demais hosts o middleware não interfere.
 */
let servidor: Server;
let porta: number;

beforeAll(async () => {
  const app = express();
  registrarSiteGuiaFornecedores(app);
  app.get("/api/publico/guia-fornecedores", (_req, res) => res.json({ origem: "api-publica" }));
  app.get("/api/trpc/qualquer", (_req, res) => res.json({ origem: "trpc" }));
  app.get("*", (_req, res) => res.send("app-interno"));
  await new Promise<void>(ok => { servidor = app.listen(0, "127.0.0.1", ok); });
  porta = (servidor.address() as AddressInfo).port;
});
afterAll(async () => { await new Promise(ok => servidor.close(ok)); });

type Resposta = { status: number; headers: { get(nome: string): string | null }; text(): Promise<string>; json(): Promise<unknown> };

/** `fetch` do Node não deixa trocar o header Host; `http.request` deixa. */
const pedir = (caminho: string, host: string) =>
  new Promise<Resposta>((ok, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, path: caminho, headers: { host } }, res => {
      const partes: Buffer[] = [];
      res.on("data", parte => partes.push(parte));
      res.on("end", () => {
        const corpo = Buffer.concat(partes).toString("utf8");
        ok({
          status: res.statusCode ?? 0,
          headers: { get: nome => (res.headers[nome.toLowerCase()] as string | undefined) ?? null },
          text: async () => corpo,
          json: async () => JSON.parse(corpo),
        });
      });
    });
    req.on("error", falha);
    req.end();
  });

describe("site público do Guia de Fornecedores", () => {
  it("entrega a página e o módulo do perfil no host do guia, chamando a API na mesma origem", async () => {
    const pagina = await pedir("/", "www.acheigrafica.com");
    expect(pagina.status).toBe(200);
    const html = await pagina.text();
    expect(html).toContain("Encontre parceiros mais próximos de você");
    expect(html).toContain('const API_BASE = "";');
    expect(html).not.toContain("vercel.app");

    const modulo = await pedir("/profile-view.mjs", "acheigrafica.com");
    expect(modulo.status).toBe(200);
    expect(modulo.headers.get("content-type")).toContain("javascript");
    expect(await modulo.text()).toContain("export function renderPerfilFornecedor");
  });

  it("deixa passar só a API pública do guia e esconde o resto no host do guia", async () => {
    expect(await (await pedir("/api/publico/guia-fornecedores", "acheigrafica.com")).json()).toEqual({ origem: "api-publica" });
    expect((await pedir("/api/trpc/qualquer", "acheigrafica.com")).status).toBe(404);
    const outro = await pedir("/login", "acheigrafica.com");
    expect(outro.status).toBe(302);
    expect(outro.headers.get("location")).toBe("/");
  });

  it("não interfere nos outros hosts", async () => {
    expect(await (await pedir("/", "radrasis.com")).text()).toBe("app-interno");
    expect(await (await pedir("/api/trpc/qualquer", "www.radrasis.com")).json()).toEqual({ origem: "trpc" });
  });

  it("lê os hosts de GUIA_FORNECEDORES_HOSTS, com acheigrafica.com como padrão", () => {
    expect([...hostsDoGuia(undefined)]).toEqual(["acheigrafica.com", "www.acheigrafica.com"]);
    expect([...hostsDoGuia(" Guia.Exemplo.com , ")]).toEqual(["guia.exemplo.com"]);
  });
});
