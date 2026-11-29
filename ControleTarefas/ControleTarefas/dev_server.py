"""
Servidor local de desenvolvimento (Python 3 padrão — zero dependências externas).
Reproduz exatamente as mesmas rotas da Vercel:
  - Arquivos estáticos em ./public/
  - GET  /api/config
  - POST /api/analyze-audio

Uso:
  python dev_server.py
"""

from __future__ import annotations

import http.server
import json
import os
import re
import socketserver
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
PORT = int(os.environ.get("PORT", "8000"))

RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "transcricao": {
            "type": "STRING",
            "description": "Transcrição fiel, limpa e pontuada de tudo que foi falado no áudio em português.",
        },
        "tarefas": {
            "type": "ARRAY",
            "description": "Lista de tarefas ou anotações extraídas do áudio (pelo menos 1 item).",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "titulo": {"type": "STRING"},
                    "descricao": {"type": "STRING"},
                    "detalhes": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "data": {"type": "STRING"},
                    "horario": {"type": "STRING"},
                    "importancia": {"type": "STRING", "enum": ["alta", "media", "baixa"]},
                    "categoria": {"type": "STRING"},
                },
                "required": ["titulo", "descricao", "detalhes", "data", "horario", "importancia", "categoria"],
            },
        },
    },
    "required": ["transcricao", "tarefas"],
}


def load_env_file() -> dict[str, str]:
    env = dict(os.environ)
    for filename in (".env", ".env.local"):
        path = ROOT / filename
        if not path.exists():
            continue
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key:
                env[key] = val
    return env


def build_prompt(today: str, weekday: str, time_now: str) -> str:
    return f"""Você é um assistente pessoal brasileiro muito cuidadoso, especializado em transformar áudios do dia a dia em tarefas e anotações organizadas para um calendário.

Contexto temporal atual do usuário:
- Data de hoje: {today} ({weekday})
- Horário atual: {time_now}

Instruções importantes:
1. Transcreva fielmente tudo o que foi falado no áudio no campo "transcricao", corrigindo apenas hesitações óbvias e colocando pontuação natural em português do Brasil.
2. Extraia TODAS as tarefas, compromissos ou anotações mencionados. Se a pessoa falar de 2 ou mais assuntos distintos no mesmo áudio, crie um item separado em "tarefas" para cada um. Se for apenas um assunto ou registro/anotação, crie 1 item.
3. Converta expressões relativas de tempo usando a data de hoje ({today}, {weekday}):
   - "hoje" -> {today}
   - "amanhã", "depois de amanhã", "na sexta", "semana que vem", "dia 15", "ontem" -> calcule a data exata YYYY-MM-DD.
   - Se nenhuma data for mencionada, use {today}.
4. Só preencha "horario" (HH:MM) se o áudio mencionar um horário específico. Caso contrário, deixe "".
5. Classifique "importancia" como "alta", "media" ou "baixa".
6. Coloque detalhes práticos (nomes, endereços, telefones, valores, itens para levar/comprar, observações) na lista "detalhes".
7. Escreva sempre em português do Brasil claro, simples e acolhedor."""


def normalize_tasks(parsed: dict, fallback_date: str) -> dict:
    date_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
    time_re = re.compile(r"^\d{2}:\d{2}$")

    transcricao = str(parsed.get("transcricao") or "").strip()
    raw_tasks = parsed.get("tarefas")
    if not isinstance(raw_tasks, list) or not raw_tasks:
        raw_tasks = [
            {
                "titulo": (transcricao[:65] if transcricao else "Nova anotação por áudio"),
                "descricao": transcricao,
                "detalhes": [],
                "data": fallback_date,
                "horario": "",
                "importancia": "media",
                "categoria": "Pessoal",
            }
        ]

    tarefas = []
    for t in raw_tasks:
        d = t.get("data") if isinstance(t.get("data"), str) and date_re.match(t.get("data")) else fallback_date
        h = t.get("horario") if isinstance(t.get("horario"), str) and time_re.match(t.get("horario")) else ""
        imp = t.get("importancia") if t.get("importancia") in ("alta", "media", "baixa") else "media"
        det = [str(x).strip() for x in (t.get("detalhes") or []) if str(x).strip()]
        tarefas.append(
            {
                "titulo": str(t.get("titulo") or "Tarefa sem título").strip()[:120],
                "descricao": str(t.get("descricao") or "").strip(),
                "detalhes": det,
                "data": d,
                "horario": h,
                "importancia": imp,
                "categoria": str(t.get("categoria") or "Pessoal").strip()[:30],
            }
        )
    return {"transcricao": transcricao, "tarefas": tarefas}


class AppHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        if parsed_url.path == "/api/config":
            env = load_env_file()
            fb = {
                "apiKey": env.get("FIREBASE_API_KEY", ""),
                "authDomain": env.get("FIREBASE_AUTH_DOMAIN", ""),
                "projectId": env.get("FIREBASE_PROJECT_ID", ""),
                "storageBucket": env.get("FIREBASE_STORAGE_BUCKET", ""),
                "messagingSenderId": env.get("FIREBASE_MESSAGING_SENDER_ID", ""),
                "appId": env.get("FIREBASE_APP_ID", ""),
            }
            fb_ok = bool(fb["apiKey"] and fb["authDomain"] and fb["projectId"] and fb["appId"])
            self.send_json(
                200,
                {
                    "firebaseConfigured": fb_ok,
                    "firebase": fb if fb_ok else None,
                    "aiConfigured": bool(env.get("GEMINI_API_KEY")),
                },
            )
            return
        super().do_GET()

    def do_POST(self):
        parsed_url = urllib.parse.urlparse(self.path)
        if parsed_url.path != "/api/analyze-audio":
            self.send_json(404, {"error": "Rota não encontrada"})
            return

        env = load_env_file()
        api_key = env.get("GEMINI_API_KEY", "").strip()
        if not api_key or api_key == "cole_sua_chave_gemini_aqui":
            self.send_json(
                503,
                {
                    "error": "A chave GEMINI_API_KEY ainda não foi configurada no arquivo .env.local.",
                    "code": "MISSING_API_KEY",
                },
            )
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length)
            body = json.loads(raw_body.decode("utf-8"))

            audio_b64 = body.get("audioBase64")
            mime_type = str(body.get("mimeType") or "audio/webm").split(";")[0].strip()
            text_note = body.get("textNote")
            today_str = body.get("today")
            if not isinstance(today_str, str) or not re.match(r"^\d{4}-\d{2}-\d{2}$", today_str):
                today_str = date.today().isoformat()
            weekday = str(body.get("weekday") or "hoje")
            time_now = str(body.get("timeNow") or "12:00")

            if not audio_b64 and not text_note:
                self.send_json(400, {"error": "Envie um áudio ou texto para análise."})
                return

            parts = [{"text": build_prompt(today_str, weekday, time_now)}]
            if audio_b64:
                parts.append({"inline_data": {"mime_type": mime_type, "data": audio_b64}})
            else:
                parts.append({"text": f'Texto ditado/anotado pelo usuário:\n"""\n{str(text_note)[:8000]}\n"""'})

            raw_model = env.get("GEMINI_MODEL", "gemini-3.8-flash").strip()
            model = re.sub(r"^models/", "", raw_model, flags=re.IGNORECASE) or "gemini-3.8-flash"
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(api_key)}"
            )
            attempts = (
                [{"thinkingLevel": "minimal"}, {"thinkingBudget": 0}, None]
                if model.lower().startswith("gemini-3")
                else [{"thinkingBudget": 0}, None]
            )
            gemini_data = None
            last_err = None
            for thinking_cfg in attempts:
                gen_cfg = {
                    "temperature": 0.2,
                    "maxOutputTokens": 1600,
                    "responseMimeType": "application/json",
                    "responseSchema": RESPONSE_SCHEMA,
                }
                if thinking_cfg is not None:
                    gen_cfg["thinkingConfig"] = thinking_cfg
                req_payload = json.dumps(
                    {
                        "contents": [{"role": "user", "parts": parts}],
                        "generationConfig": gen_cfg,
                    }
                ).encode("utf-8")
                req = urllib.request.Request(
                    url,
                    data=req_payload,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(req, timeout=55) as resp:
                        gemini_data = json.loads(resp.read().decode("utf-8"))
                        break
                except urllib.error.HTTPError as e:
                    err_body = e.read().decode("utf-8", errors="replace")
                    if e.code == 400 and "thinking" in err_body.lower():
                        last_err = (e.code, err_body)
                        continue
                    friendly = "Não foi possível analisar com a IA agora."
                    if e.code == 429:
                        friendly = "Limite momentâneo da API gratuita do Gemini atingido. Aguarde alguns segundos e tente novamente."
                    elif e.code in (400, 403):
                        friendly = "Verifique se a chave GEMINI_API_KEY está correta e ativa no Google AI Studio."
                    self.send_json(429 if e.code == 429 else 502, {"error": friendly, "details": err_body[:400]})
                    return
            if gemini_data is None:
                code, err_body = last_err or (502, "")
                self.send_json(502, {"error": "Não foi possível analisar com a IA agora.", "details": err_body[:400]})
                return

            text_out = (
                gemini_data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text")
            )
            if not text_out:
                self.send_json(502, {"error": "A IA não retornou resposta legível. Tente novamente."})
                return

            parsed = json.loads(text_out)
            self.send_json(200, normalize_tasks(parsed, today_str))

        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            friendly = "Não foi possível analisar o áudio com a IA agora."
            if e.code == 429:
                friendly = "Limite momentâneo da API gratuita do Gemini atingido. Aguarde alguns segundos e tente novamente."
            elif e.code in (400, 403):
                friendly = "Verifique se a chave GEMINI_API_KEY está correta e ativa no Google AI Studio."
            self.send_json(429 if e.code == 429 else 502, {"error": friendly, "details": err_body[:400]})
        except Exception as exc:
            self.send_json(500, {"error": "Erro interno ao processar o áudio.", "details": str(exc)})


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", PORT), AppHandler) as httpd:
        print(f"App rodando em http://localhost:{PORT}")
        print("Pressione Ctrl+C para encerrar.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServidor encerrado.")
