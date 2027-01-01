const express = require("express");
const http = require("node:http");
const request = require("supertest");
const { chatTranslation } = require("../../server/chatTranslation.js");

const answer = JSON.stringify({
  translation: "Buenos días",
  "notable words": [{ word: "días", explanation: "days" }],
});
const completion = (content) => ({ choices: [{ message: { content } }] });

let server, base, seen, status, body;

beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    let data = "";
    req.setEncoding("utf8");
    for await (const chunk of req) data += chunk;
    seen.push({ path: req.url, auth: req.headers.authorization, json: JSON.parse(data) });
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/team/v1/`;
});

afterAll(() => new Promise(resolve => server.close(resolve)));

beforeEach(() => {
  seen = [];
  status = 200;
  body = completion(answer);
});

function translate(input, key) {
  const app = express();
  app.use(express.json());
  app.post("/", chatTranslation({
    OPENAI_BASE_URL: base,
    OPENAI_MODEL: "team/translator",
    OPENAI_API_KEY: key,
  }));
  return request(app).post("/").send(input);
}

test("preserves the prompt, uses server configuration and returns the UI envelope", async () => {
  const prompt = "  東京 🌐 café 한국어 ".repeat(120);
  const result = await translate({ prompt, model: "override", stream: true }, "fixture");
  expect(result.status).toBe(200);
  expect(result.body).toEqual({ response: answer });
  expect(seen).toHaveLength(1);
  expect(seen[0].path).toBe("/team/v1/chat/completions");
  expect(seen[0].auth).toBe("Bearer fixture");
  expect(seen[0].json).toMatchObject({
    model: "team/translator",
    stream: false,
    response_format: { type: "json_object" },
  });
  expect(seen[0].json.messages[1]).toEqual({ role: "user", content: prompt });
});

test("a local model can run without an API key", async () => {
  expect((await translate({ prompt: "Hello" })).status).toBe(200);
  expect(seen[0].auth).toBeUndefined();
});

test.each([
  [429, { error: "private detail" }, 429],
  [503, { error: "private detail" }, 502],
  [200, completion("not JSON"), 502],
  [200, completion('{"translation":"hello","notable words":[null]}'), 502],
  [200, { choices: [] }, 502],
])("handles upstream %s without replaying the request", async (code, reply, expected) => {
  status = code;
  body = reply;
  const result = await translate({ prompt: "Hello" });
  expect(result.status).toBe(expected);
  expect(result.text).not.toContain("private detail");
  expect(seen).toHaveLength(1);
});

test("incomplete configuration and missing prompts never send a request", async () => {
  expect(chatTranslation({ OPENAI_MODEL: "demo" })).toBeNull();
  expect(chatTranslation({ OPENAI_BASE_URL: base })).toBeNull();
  expect(chatTranslation({ OPENAI_BASE_URL: "invalid", OPENAI_MODEL: "demo" })).toBeNull();
  expect((await translate({})).status).toBe(400);
  expect(seen).toHaveLength(0);
});
