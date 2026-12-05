# Voice form filling with n8n

A worker who reads and writes slowly can fill a whole form by speaking once.
For example: "کل لاہور میں دس کرتوں کی سلائی، کپڑا کٹا ہوا ہے، چار ہزار روپے".
The app shows what it understood, can read it aloud, and saves it **only after
she taps "Yes, save"**.

```
App (big mic on the form)
  │ records → 16 kHz mono WAV → base64
  ▼
Supabase Edge Function `voice-fill`   (checks she is signed in, 30 calls/hour per account)
  │ POST + header X-Tarkeeia-Key
  ▼
n8n workflow  (Webhook → Gemini → check against the schema → reply)
  │ { transcript, data, missing }
  ▼
App shows "Is this right?" → Yes, save → inserts with her own login (row-level security)
```

n8n never touches the database and needs no database key. It only turns audio
plus a schema into suggested values.

Forms with the big mic: **Post a job** (`form: "job"`, saved to `jobs`) and
**Set up your profile** (`form: "profile"`, saved to `profiles`). Every text
box also keeps its own small mic (browser speech recognition), which works
without n8n.

## 1. What you need

- An n8n instance: n8n Cloud, or self-hosted with a public HTTPS URL.
- A free Gemini API key from https://aistudio.google.com/apikey. The free tier is enough for a hackathon.
- The shared secret for the `X-Tarkeeia-Key` header. Claude generated one and
  keeps it out of the repo. The same value goes into n8n (step 3) and into Supabase (step 4).

## 2. The prompt to paste into the n8n AI workflow builder

Copy everything inside the box.

````text
Build an n8n workflow named "Tarkeeia Niswan – voice form fill".

PURPOSE
It receives a short voice recording (Urdu, Punjabi, English or a mix) from a
women's job app in Pakistan, plus the JSON Schema of the form being filled. It
sends both to Google Gemini, which listens to the audio and returns the form
values. It checks the values against the schema and replies with JSON. It must
NOT write to any database. It only answers the request.

NODES, IN THIS ORDER

1. Webhook (trigger)
   - HTTP method: POST
   - Path: tarkeeia-voice
   - Authentication: Header Auth, using a credential named "Tarkeeia key" with
     header name "X-Tarkeeia-Key" (I will paste the secret value myself).
   - Respond: "Using 'Respond to Webhook' node".
   - Raw body off; the body is JSON shaped like this:
     {
       "form": "job" | "profile",
       "lang": "ur" | "en" | "pa" | "sd" | "ps" | "bal",
       "audio": { "mime": "audio/wav", "base64": "<base64 WAV, 16 kHz mono>" },
       "schema": { "type": "object", "properties": { ... }, "required": [ ... ] },
       "context": { "today": "YYYY-MM-DD", "weekday": "Friday", "timezone": "Asia/Karachi", "city": "Lahore" }
     }
   - Set the maximum request body size to at least 16 MB if your n8n has that option.

2. Code node "Build Gemini request" (JavaScript, run once for all items)
   Use exactly this code:

   const b = $input.first().json.body;
   const prompt = [
     'You fill in a form for a job app used by women in Pakistan, many of whom read and write little.',
     'Listen to the audio. The speaker may use Urdu, Punjabi, Saraiki, Pashto, Sindhi, English, or a mix.',
     'Return ONLY a JSON object with exactly these keys:',
     '  "transcript": what the speaker said, written in the script of the language spoken (Urdu in Urdu script).',
     '  "data": an object whose keys are ONLY the property names of the JSON Schema below, filled from what the speaker said.',
     '  "missing": an array of names of the schema\'s "required" properties that the speaker did not say.',
     'Rules:',
     '- Never invent or guess a value that was not said. Leave a property out if it was not said.',
     '- Follow each property\'s "description", "enum", "pattern", "minimum" and "maximum" exactly.',
     '- For enum properties use exactly one of the listed values (in English), mapping Urdu words to them.',
     '- Numbers: spoken numbers become digits. Urdu number words count: ہزار = 1000, سو = 100, لاکھ = 100000, ڈیڑھ = 1.5, ڈھائی = 2.5, سوا = +0.25, ساڑھے = +0.5.',
     '- Phone numbers and CNIC digits said one by one stay as a string of digits.',
     '- Dates: work them out from today = ' + b.context.today + ' (' + b.context.weekday + ', ' + b.context.timezone + '). "آج" = today, "کل" = tomorrow, "پرسوں" = the day after tomorrow, a weekday = its next date. Write YYYY-MM-DD.',
     '- If the city is not said, leave it out (the app already knows ' + (b.context.city || 'none') + ').',
     '- Keep text values short and in the speaker\'s own words and language; fix obvious filler words only.',
     '- If the audio is silent or not speech, return {"transcript":"","data":{},"missing":[]}.',
     'Form: ' + b.form + '. App language: ' + b.lang + '.',
     'JSON Schema:',
     JSON.stringify(b.schema),
   ].join('\n');
   return [{ json: {
     schema: b.schema,
     geminiBody: {
       contents: [{ role: 'user', parts: [
         { text: prompt },
         { inline_data: { mime_type: b.audio.mime || 'audio/wav', data: b.audio.base64 } },
       ] }],
       generationConfig: { temperature: 0, responseMimeType: 'application/json' },
     },
   } }];

3. HTTP Request node "Ask Gemini"
   - Method: POST
   - URL: https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent
     (if that model is not available, use the newest "Flash" Gemini model that accepts audio)
   - Authentication: Generic credential type → Header Auth, credential named
     "Gemini key", header name "x-goog-api-key" (I will paste my key myself).
   - Send Body: JSON, "Using JSON", body = {{ JSON.stringify($json.geminiBody) }}
   - Timeout: 45000 ms.
   - Settings → On Error: "Continue (using regular output)", so a Gemini error
     still reaches the next node.

4. Code node "Check against schema" (JavaScript, run once for all items)
   Use exactly this code:

   const schema = $('Build Gemini request').first().json.schema;
   const res = $input.first().json;
   let parsed = {};
   try {
     let text = res.candidates[0].content.parts.map(p => p.text || '').join('');
     text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
     parsed = JSON.parse(text);
   } catch (e) {
     return [{ json: { ok: false, error: 'model', transcript: '', data: {}, missing: schema.required || [] } }];
   }
   const props = schema.properties || {};
   const data = {};
   const raw = (parsed && typeof parsed.data === 'object' && parsed.data) || {};
   const digits = (s) => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
   for (const [key, p] of Object.entries(props)) {
     let v = raw[key];
     if (v === undefined || v === null || v === '') continue;
     if (p.type === 'integer' || p.type === 'number') {
       v = Number(digits(v).replace(/[^\d.]/g, ''));
       if (!isFinite(v)) continue;
       if (p.type === 'integer') v = Math.round(v);
       if (p.minimum !== undefined && v < p.minimum) continue;
       if (p.maximum !== undefined && v > p.maximum) continue;
     } else if (p.type === 'array') {
       if (!Array.isArray(v)) v = [v];
       const allowed = p.items && p.items.enum;
       v = v.map(String).filter(x => !allowed || allowed.includes(x));
       v = [...new Set(v)];
       if (!v.length) continue;
     } else {
       v = digits(String(v)).trim();
       if (p.enum && !p.enum.includes(v)) continue;
       if (p.pattern) {
         if (!new RegExp(p.pattern).test(v)) {
           const d = v.replace(/\D/g, '');
           const fixed = key === 'phone' ? d.replace(/^92/, '0') : key === 'cnic_last4' ? d.slice(-4) : d;
           if (new RegExp(p.pattern).test(fixed)) v = fixed; else continue;
         }
       }
       if (p.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) continue;
       if (p.maxLength) v = v.slice(0, p.maxLength);
     }
     data[key] = v;
   }
   const missing = (schema.required || []).filter(k => !(k in data));
   return [{ json: { ok: true, transcript: String(parsed.transcript || '').slice(0, 1500), data, missing } }];

5. Respond to Webhook node
   - Respond With: JSON
   - Response Body: {{ JSON.stringify($json) }}
   - Response Code: 200
   - Header: Content-Type = application/json

Connect them in a straight line: Webhook → Build Gemini request → Ask Gemini →
Check against schema → Respond to Webhook. Do not add any database, Google
Sheets, email or storage node. Do not save the audio anywhere.
````

After the builder finishes, check it against the list above. Builders sometimes
rename nodes, and node 4 refers to "Build Gemini request" by name.

## 3. In n8n

1. Open the **Tarkeeia key** credential (Header Auth). Name: `X-Tarkeeia-Key`. Value: the shared secret.
2. Open the **Gemini key** credential (Header Auth). Name: `x-goog-api-key`. Value: your Gemini API key.
3. **Activate** the workflow, then copy the **Production URL** of the Webhook node.
   It looks like `https://<your-n8n>/webhook/tarkeeia-voice`. Do not use the test URL.

## 4. Connect it to Supabase

Set two Edge Function secrets in the dashboard (Project Settings → Edge Functions → Secrets):

| Name | Value |
| --- | --- |
| `N8N_VOICE_URL` | the production webhook URL |
| `N8N_VOICE_KEY` | the same shared secret as in n8n |

The big mic appears on the forms only once both are set. Until then, the app
simply does not show it, and the small mic in each box still works.

## 5. Test the workflow on its own

```bash
# any short WAV of someone speaking; this one says nothing, so expect empty data
python3 -c "import wave;w=wave.open('t.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(16000);w.writeframes(b'\0\0'*16000);w.close()"
```

```bash
curl -s -X POST "$N8N_VOICE_URL" -H "X-Tarkeeia-Key: $N8N_VOICE_KEY" -H 'Content-Type: application/json' \
  -d "{\"form\":\"job\",\"lang\":\"ur\",\"audio\":{\"mime\":\"audio/wav\",\"base64\":\"$(base64 -w0 t.wav)\"},\"schema\":{\"type\":\"object\",\"properties\":{\"title\":{\"type\":\"string\"},\"wage_pkr\":{\"type\":\"integer\",\"minimum\":100}},\"required\":[\"title\",\"wage_pkr\"]},\"context\":{\"today\":\"2026-12-05\",\"weekday\":\"Saturday\",\"timezone\":\"Asia/Karachi\",\"city\":\"Lahore\"}}"
```

Expected: `{"ok":true,"transcript":"","data":{},"missing":["title","wage_pkr"]}`.
Without the right `X-Tarkeeia-Key`, n8n answers 403.

## Safety

- **Nothing is saved without her "yes".** The workflow only suggests values;
  the app shows them in a confirmation card, and the insert runs under her own
  login, so row-level security and the database checks still apply.
- **No audio is kept.** It passes through the Edge Function and n8n to Gemini
  and is not stored by us. Note that Gemini's free tier may use inputs to improve
  Google's products; a paid tier or a self-hosted model avoids that.
- **No PIN or password is ever spoken into it.** If she says her whole CNIC, the recording contains it, but only the last 4 digits are kept.
- **Abuse limit:** only signed-in accounts, 30 calls per account per hour, and recordings of 2 minutes at most.
