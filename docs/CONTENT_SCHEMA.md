# Content Schema

ไฟล์บทเรียนอยู่ที่ `content/lessons/day-XXX.json` (เลขวัน 3 หลัก) ตัวอย่างดูได้ที่ [day-001.json](../content/lessons/day-001.json)

## Lesson

| field | type | หมายเหตุ |
|---|---|---|
| `day` | number | 1–365 ต้องตรงกับชื่อไฟล์ |
| `phase` | 1–4 | |
| `week` | number | 1–53 |
| `type` | `lesson` \| `review` \| `challenge` | วัน 30, 60, … เป็นบทเรียนปกติ แบบทดสอบประจำเดือนเป็นไฟล์แยกใน `content/checkpoints/` (ดูหัวข้อ Checkpoint) ค่า `checkpoint` ถูกเอาออกแล้ว |
| `cefr` | `preA1` \| `A1` \| `A2` \| `B1` \| `B2` \| `C1` | `C1` ใช้ในเฟส 4 ที่สอนคำ Oxford 5000 |
| `title` | `{ en, th }` | |
| `objectives` | `{ en, th }[]` | สิ่งที่ผู้เรียนทำได้หลังจบบท |
| `estimatedMinutes` | number | |
| `vocab` | `string[]` | ID ของคำศัพท์ใหม่ของวันนี้ (อ้างถึงคลังใน `content/vocab/`) จะเข้า SRS เมื่อจบบท |
| `sections` | `Section[]` | |

## ข้อกำหนดที่ schema ตีความไว้ (`src/lib/content/schema.ts`)

ทุก object เป็นแบบ **strict**: key ที่ไม่รู้จักถือว่าผิด (กันพิมพ์ผิด) และ string ต้องไม่ว่าง

- `cefr` ของบทเรียนรับ `C1` ด้วย (เฟส 4 สอนคำ Oxford 5000 ระดับ C1)
- **ข้อความทุกช่อง** ต้องไม่ว่าง ไม่เป็นช่องว่างล้วน และไม่มีช่องว่างหน้า/หลังข้อความ (รวม `accept`, `answer`, `words`, `choices`)
- **ทุกช่อง `th`** (`title.th`, `objectives[].th`, `instruction.th`, `question.th`, `tipTh`, `translate_th_en.th`, `glossary` (ค่า), `th` และ `examples[].th` ของคำศัพท์) ต้องมีตัวอักษรไทยอย่างน้อย 1 ตัว (U+0E00–U+0E7F)
- `objectives` และ `sections` ต้องมีอย่างน้อย 1 รายการ; `vocab` เป็น array ว่างได้ (วัน review / challenge); `exercises` ในแต่ละ section ต้องมีอย่างน้อย 1
- `id` ของ exercise ต้องตรง `^[dc]\d{3}-<skill>-\d{2}$`: `d` = บทเรียน (`dXXX`, XXX = วัน), `c` = แบบทดสอบ (`cXXX`, XXX = `afterDay`) ตัวตรวจบังคับว่าไฟล์บทเรียนมีแต่ `d` ของวันตัวเอง และไฟล์แบบทดสอบมีแต่ `c` ของ `afterDay` ตัวเอง ส่วน `<skill>` ต้องเป็นหนึ่งใน `pron` `listen` `speak` `read` `write` `vocab` (ไม่บังคับให้ตรงกับ `skill` ของ section)
- `instruction` = `{ th, en? }`; `th` จำเป็น คำสั่งยาวที่มีรายการตรวจ (ภารกิจท้ายสัปดาห์) ขึ้นบรรทัดใหม่ได้ด้วยตัวขึ้นบรรทัดจริง (`\n` ใน JSON): บรรทัดแรกเป็นหัว `h3` ตัวหนาเพียงหัวเดียว บรรทัดที่ขึ้นต้นด้วย `(1)`, `(2)` ... ติดกันเป็นรายการ `<ol>` (เลขยังเป็นข้อความเดิม) บรรทัดอื่นเป็นย่อหน้าตัวปกติ คำสั่งที่ไม่มีบรรทัดใหม่แสดงเหมือนเดิม (`Instruction.tsx`) รายการที่ผู้เรียนต้องติ๊กให้ใช้ `checklist` (ด้านล่าง) แทนรายการ (1) (2) ในคำสั่ง
- `question` ของ `listen_choose` และ `read_passage.questions[]` เป็น `{ en, th }`; `choices` เป็น `string[]` อย่างน้อย 2 ตัว; `answer` เป็นเลข index (เริ่มที่ 0) ของ `choices`
- `minimal_pair.pairs[].answer` เป็น `"a"` หรือ `"b"`
- `roleplay`: `scenario` เป็น `{ en, th }`, `aiRole` เป็น string (อังกฤษ, เก็บไว้สำหรับโหมด AI ในอนาคต ผู้เรียนไม่เห็น), `goals` เป็น `{ en, th }[]` 1–6 รายการ, `turns` (ไม่บังคับ) เป็นบทสนทนา 3–5 ตา แต่ละตาเป็น `{ partner: { en, th? }, sample: { en, th }, hint?: { th } }` (ดูหัวข้อกฎ `roleplay`)
- `free_write`: `prompt` เป็น string (ขึ้นบรรทัดใหม่ได้: แสดงแบบ `whitespace-pre-line`), `minWords` เป็นจำนวนเต็มบวก, `rubric` เป็น `string[]` (เกณฑ์ให้ AI ตรวจ) ใส่หรือไม่ก็ได้
- `checklist` (เฉพาะ `free_write` และ `speak_answer`, ไม่บังคับ): รายการตรวจของภารกิจที่ผู้เรียนติ๊กเอง `[{ th, en? }]` 2–10 ข้อ `th` ต้องมีอักษรไทย (อังกฤษที่ผู้เรียนต้องใช้เขียนปนในไทยได้ เช่น "ขึ้นต้นด้วย In my opinion,") `en` เป็นข้อความอังกฤษที่แสดงใต้ไทย (เช่น d350-write-04 "Dear + a name,") ไม่ต้องใส่เลข (1) (2) ตัวเล่นแสดงเป็น checkbox พร้อม "ทำได้ n / total ข้อ" (`free_write`: ใต้ช่องเขียน ก่อนปุ่มตรวจ; `speak_answer`: เหนือปุ่ม พูดได้ / ยังไม่คล่อง) ไม่บังคับติ๊ก ติ๊กส่งไปกับคำตอบของข้อ (`checklist: boolean[]`) ไม่ให้คะแนน ชนิดอื่นใส่ field นี้ไม่ได้ (schema ปฏิเสธ) กฎ `model-meets-checklist` อ่านทั้งคำสั่งและ `checklist[].th`; อังกฤษใน `checklist[].en` ตรวจเหมือนข้อความสองภาษา (คำที่ยังไม่สอน ฯลฯ) ภารกิจที่ใช้: d350-write-04, d357-write-03, d364-write-03, d365-speak-02
- `read_passage.text` แสดงแบบ `whitespace-pre-line`: `\n` = ขึ้นบรรทัดใหม่ (บทสนทนา, หัวข่าว), `\n\n` = ย่อหน้าใหม่ที่มีบรรทัดว่างคั่น (d365-read-01)
- `read_passage.glossary` เป็น `{ [word]: คำแปลไทย }`
- `vocab_match.pairs` ต้องมีอย่างน้อย 2 คู่; `vocabId` ทุกที่ต้องตรง `^v-[a-z0-9]+(-[a-z0-9]+)*$`
- `dictation`, `translate_th_en`, `fill_blank` มี `strict: boolean` (ไม่บังคับ) ปิดการพับคำย่อ/ตัวเลขของข้อนั้น
- `arrange_words.words` อย่างน้อย 2 คำ; `answer` เป็นประโยคเดียว (string); `accept` (ไม่บังคับ) เป็น `string[]` อย่างน้อย 1 รายการ; `statementOnly` (ไม่บังคับ, boolean) บอกกฎ `arrange-question` ว่าข้อนี้รับเฉพาะประโยคบอกเล่า
- `fill_blank.answer` เป็น array ของคำตอบ **หนึ่งตัวต่อหนึ่ง `___`** ตามลำดับ
- ใน VocabItem `forms` เป็น `{ [ชื่อรูปผัน]: string }` ชื่อใดก็ได้ (ไม่จำกัดแค่ตัวอย่าง) และ `topics` ต้องเป็น slug ในรายการของ VOCABULARY.md หัวข้อ 3 เท่านั้น ห้ามซ้ำ
- `oxford`: list `"3000"` ใช้ระดับ A1–B2, list `"5000"` ใช้ระดับ B2–C1, list `"none"` (คำที่ไม่อยู่ในรายการ Oxford; `level` เป็นระดับที่หลักสูตรประเมินเอง) ใช้ระดับ A1–B2

## การเทียบคำตอบ (`src/lib/answers/normalize.ts`)

คำตอบที่พิมพ์ (`dictation`, `translate_th_en`, `arrange_words`, `fill_blank`) ถูก normalise ทั้งสองฝั่งก่อนเทียบ ด้วยกติกาเดียวกันเป๊ะ:

1. ตัดอักขระความกว้างศูนย์ (U+200B–U+200D, U+FEFF)
2. เปลี่ยน apostrophe ที่หน้าตาคล้ายกัน `’` `‘` `ʼ` `´` `` ` `` เป็น `'` (แป้นพิมพ์ iPhone พิมพ์ "I’m")
3. Unicode NFKC (แปลง `？！，` เต็มความกว้างเป็น `?!,` และตัว `…` เป็น `...`)
4. แปลงเป็นตัวพิมพ์เล็ก
5. ลบ `.` `!` `?` `,` `:` `;` ทุกตำแหน่ง (แทนด้วยช่องว่าง; `:` `;` เพิ่มจากรีวิว PR 123 เพราะผู้เรียนได้ยินทวิภาคไม่ได้)
6. ยุบช่องว่างซ้ำและตัดหัวท้าย

7. (เฉพาะตอนเทียบ ไม่ใช่ตอนแสดงผล) พับรูปที่ผู้เรียนเลือกเขียนได้อิสระให้เป็นรูปเดียว ทั้งสองฝั่ง (`src/lib/answers/equivalents.ts`) ใช้กับ `dictation`, `translate_th_en`, `fill_blank` และ `arrange_words` ผ่านฟังก์ชันเดียวกันที่ client, server และตัวสุ่มแผ่นป้าย และ **ปิดได้เป็นรายข้อด้วย `strict: true`** (ดูข้างล่าง)

| พับให้เท่ากัน (เขียนรูปเดียวพอ) | ไม่พับ (ต้องใส่ทุกรูปใน `accept` หรือตั้ง `strict: true`; ตัวตรวจกฎ `answer-forms` บังคับ) |
|---|---|
| คำย่อที่มีความหมายเดียว: `I'm`=`I am`, `you're`, `isn't`, `aren't`, `don't`..., `there'll`=`there will` (สัปดาห์ 39b), และ `he's`/`she's`/`it's`/`that's`/`what's`... = `... is` **เฉพาะเมื่อคำถัดไป (ข้าม `not` ได้หนึ่งคำ แล้วข้าม `very` ได้หนึ่งคำ เช่น `She's very happy` = `She is very happy`) เป็น a/an/the/my/your..., เลข, `in/at/on/from/here/there...`, คำ `-ing`, หรือ adjective ในรายการ `ADJECTIVES`** (รายการปิดใน `equivalents.ts`: `He's a teacher`, `She's happy`, `It's in the bag`, `He's reading`), `isn't`, `aren't`, `don't`, `doesn't`, `can't`=`cannot`, `won't`, `I'll`... (ตาราง `CONTRACTIONS`) | `'s` ก่อนคำอื่นทุกคำ เช่น adverb (`He's never been`, `She's just finished`), สรรพนาม (`What's he done`) หรือคำที่ไม่รู้จัก, และก่อน past participle (ตาราง `PARTICIPLES` ใน `equivalents.ts`: `come`, `had`, `sat`, `bought`... ทุกคำที่ผันไม่ปกติ) หรือคำ `-ed` ตั้งแต่ 5 ตัวอักษร (`He's tired`, `He's gone`: is หรือ has?) `very` โปร่งใสเพราะไม่มี perfect ตามหลัง `very` ได้ (หลัง `very` ใช้การตรวจ adjective/participle แบบเดียวกับหลัง `not`: `He's very tired` ยังไม่พับ) แต่ `very much` (`He's very much done it`), `really`, `so`, `too`, `quite` **ไม่** โปร่งใส (`He's really done it` เป็น perfect ได้) ทั้งสองทิศทาง: `He's come home` ไม่เท่ากับ `He has come home` และไม่เท่ากับ `He is come home` (ผิดไวยากรณ์ จึงตรวจว่าไม่ถูกรับ) |
| `'s` ก่อน `been`/`got` = `has` (`He's been` = `He has been`; ไม่เท่ากับ `He is been`) | `'d` ยกเว้นก่อน `like`/`love` (`I'd like` = `I would like`) **past perfect (สัปดาห์ 40):** `I'd left` ไม่เท่ากับ `I had left` (ไม่พับเพราะ 'd เป็น had หรือ would ก็ได้) ทุกคำตอบที่มี สรรพนาม + had + กริยาช่อง 3 ต้องมีรูป `'d` ด้วย และกลับกัน (กฎ `answer-forms`; would ไม่นับเป็นรูปเต็มของ 'd หน้ากริยาช่อง 3 ยกเว้นกริยาช่อง 3 ที่สะกดเหมือนช่อง 1 เช่น quit, put, come) |
| `name's` (`My name's Ann` = `My name is Ann`) | ชื่อ + `'s` (`Sam's from Japan` อาจเป็น possessive) ต้องใส่รูปเต็ม `Sam is ...` หรือ `strict`; กลับทิศก็เหมือนกัน: `Sam is happy` ไม่เท่ากับ `Sam's happy`, `He has finished` ไม่เท่ากับ `He's finished`, `I would go` ไม่เท่ากับ `I'd go` |
| ตัวเลข 1–20, 30–90, 100: `10`=`ten`, `a hundred`=`one hundred`=`100` | ลำดับที่ทุกตัว (`first`/`1st`, `twenty-first`/`21st`, `thirtieth`/`30th`), `zero`/`0`, เลข 101 ขึ้นไป, เลขที่มี `,` (`1,000`) (`3:30` / `3.30` กลายเป็น `3 30` = `three thirty`), เลขนำหน้าด้วย 0 |
| 21–99: `21`=`twenty-one`=`twenty one` | `a 100` (ไม่เท่ากับ `100`), `110` (ไม่เท่ากับ `ten`) |
| `its` ≠ `it's`, `his` ≠ `he's` (ไม่แตะ) | |

8. (เฉพาะตอนเทียบ) **สะกดแบบอังกฤษ/อเมริกันพับเป็นคำเดียวกัน** (`src/lib/answers/spelling.ts`): `colour`=`color`, `grey`=`gray`, `favourite`=`favorite`, `centre`=`center`, `mum`=`mom`, `neighbour`, `travelling`/`traveling`, `practise`/`practice`, `organise`/`organize`, `pyjamas`/`pajamas`, `jewellery`/`jewelry`, `aeroplane`/`airplane` ... รวมรูปผันที่มีจริง (`colours`, `coloured`) ใช้ **ตารางปิดของคู่คำ** ไม่ใช้กฎต่อท้าย (`-our`→`-or` จะทำให้ `four`/`hour`/`your` กลายเป็นคำอื่น) และไม่ใส่คู่ที่อีกฝั่งเป็นคนละคำ (`check`/`cheque`, `story`/`storey`, `whisky`/`whiskey`) ผู้เขียนเขียนรูปเดียวพอ ไม่ต้องใส่อีกสะกดใน `accept` ปิดได้ด้วย `strict: true` ข้อควรรู้: `practise` (กริยา) กับ `practice` (นาม) ถูกพับเป็นคำเดียวกัน

**`strict: true`** (ไม่บังคับ) ใช้ได้กับ `dictation`, `translate_th_en`, `fill_blank` ปิดการพับ เหลือเพียงตัวพิมพ์เล็กใหญ่/เครื่องหมาย/ช่องว่าง ตัวอย่างข้อที่ต้องใช้: คำตอบของ `fill_blank` ที่เป็นคำย่อหรือตัวเลข (`answer: ["ten"]`) **ต้องตั้ง `strict` ให้ชัด** (`true` = รับ `ten` เท่านั้น, `false` = รับ `10` ด้วย) กฎ `answer-forms` บังคับ

ตัวอย่าง: `"B, U, S"` กับ `"b u s"` ตรงกัน, `"Nice to meet you…"` ตรงกับ `"Nice to meet you."`, `"He's 10"` ตรงกับ `"He is ten"` แต่ `"B-U-S"` ไม่ตรงกับ `"B U S"` (ขีดกลางไม่ถูกลบ) และ `"Its a door"` ไม่ตรงกับ `"It's a door"`

**แนวทางเขียน `accept`**
- ไม่ต้องใส่รูปที่ต่างกันแค่ตัวพิมพ์ใหญ่เล็ก หรือเครื่องหมาย `. ! ? ,` (`"Nice to meet you"` ครอบคลุม `"nice to meet you!"`)
- **ไม่ต้องใส่** รูปที่ตัวตรวจพับให้ (คอลัมน์ซ้ายของตารางข้อ 7: `I'm` / `I am`, `10` / `ten`, `21` / `twenty-one`) เขียนรูปเดียวพอ แต่รูปในคอลัมน์ขวา (`'s` + participle, ชื่อ + `'s`, ลำดับที่, เลขใหญ่, zero) **ต้องใส่ทุกรูป** หรือตั้ง `strict: true`
- ต้องใส่รูปที่ต่างจริง: คำพ้อง (`"Pleased to meet you"`) ลำดับคำที่ถูกอีกแบบ และขีดกลาง (`"b-u-s"`)
- `dictation`: `audioText` ถือเป็นคำตอบที่รับเสมอ จึงไม่ต้องซ้ำใน `accept` และถ้าไม่มี `accept` จะใช้ `audioText` อย่างเดียว
- `arrange_words`: ถ้าแผ่นป้ายต่อเป็นประโยคถูกต้องได้มากกว่าหนึ่งแบบ ให้ใส่แบบอื่นใน `accept` (เช่น `answer: "My name is Sam"`, `accept: ["Sam is my name"]`) validator ตรวจว่าทุกรายการใช้แผ่นป้ายครบพอดี เทียบตัวพิมพ์เล็กใหญ่แบบไม่สนใจ เพราะตัวพิมพ์ของแผ่นป้ายตามประโยคใน `answer` (เช่น ป้าย `This` กับคำตอบ `Is this my pen`) และต้องเว้นวรรคเดียวระหว่างคำ ตอนแสดงผล player แสดงแผ่นป้ายเป็นตัวพิมพ์เล็กเสมอ เพื่อไม่ให้ตัวพิมพ์ใหญ่บอกใบ้คำแรก ยกเว้น `I` (และ `I'm` ฯลฯ) และคำที่ขึ้นต้นด้วยตัวพิมพ์ใหญ่กลางประโยคใน `answer` หรือ `accept` ข้อใดข้อหนึ่ง (ชื่อเฉพาะ เช่น `Sam`) แผ่นแรกในแถวคำตอบแสดงตัวพิมพ์ใหญ่ เป็นการแสดงผลเท่านั้น: ข้อความที่ส่งตรวจใช้คำตามต้นฉบับใน `words` และการตรวจไม่สนตัวพิมพ์ ดังนั้นใน `words` ใส่ตัวพิมพ์ตามที่ขึ้นต้นประโยคใน `answer` ได้ตามเดิม
- `fill_blank`: ช่องหนึ่งรับคำตอบที่ถูกได้หนึ่งสตริง (ข้อจำกัดที่ทราบแล้ว)
- ข้อความว่าง (หลัง normalise) ไม่ถือว่าตรงกับอะไรเลย

**`phonemes` (ไม่บังคับ ทุกชนิด)** `phonemes: string[]` รหัสเสียง (ชุดเดียวกับ `phoneme_intro.phoneme` เช่น `"ae"`) ที่ exercise นี้ฝึก ถ้ามีจะกำหนด tag `phoneme:<p>` ของ attempt ตรงๆ ถ้าไม่มี ระบบใช้กฎเดิม (รหัสของ `phoneme_intro` ในบทเดียวกัน สำหรับ section pronunciation และ `minimal_pair`/`phoneme_intro`) ใช้กับวันทบทวนที่ไม่มี `phoneme_intro` ยังไม่ได้ใส่ใน content ปัจจุบัน

## กฎที่ `content:validate` ตรวจเพิ่ม

เกินกว่าที่ schema ตรวจได้ในไฟล์เดียว (รันด้วย `make validate`):
- `day` ตรงกับชื่อไฟล์ `day-XXX.json`
- exercise ID ไม่ซ้ำทั้ง repo (บทเรียนและแบบทดสอบใช้แผนที่เดียวกัน) และเลข `XXX` ใน ID เท่ากับ `day` ของบทนั้น; ID ในไฟล์บทเรียนต้องขึ้นต้น `d` (ขึ้นต้น `c` = ผิด)
- `listen_choose.answer` และ `read_passage.questions[].answer` เป็น index ที่มีอยู่ใน `choices`
- `arrange_words.answer` ใช้คำใน `words` ครบและไม่เกิน (นับซ้ำด้วย แยกคำด้วยช่องว่าง เทียบตรงตัว รวมตัวพิมพ์ใหญ่และเครื่องหมายวรรคตอน)
- `fill_blank`: ช่องว่างคือ `___` (underscore 3 ตัวพอดี) ห้ามมี underscore ยาวอย่างอื่น และจำนวนช่องเท่ากับจำนวน `answer`
- `arrange_words`: เทียบ token ของ `answer` (แยกด้วยช่องว่าง) กับ token ของ `words` (ป้ายที่มีหลายคำ เช่น `"New York"` ถูกแยกเป็น 2 token) และ `answer` ต้องเว้นวรรคเดียวระหว่างคำ
- `choices` ของ `listen_choose` และ `read_passage.questions[]` ห้ามซ้ำ (เทียบแบบตัดช่องว่าง ไม่สนตัวพิมพ์); `minimal_pair` ต้องมี `a` ไม่เท่ากับ `b`; `vocab_match` ห้ามมี `vocabId` ซ้ำ
- `week` = `ceil(day / 7)`; `phase`: 1 = วัน 1–60, 2 = 61–150, 3 = 151–270, 4 = 271–365
- exercise `vocab_match` / `spell_word` / `use_in_sentence` อ้างได้เฉพาะคำที่ถูกสอนเป็นคำใหม่ (อยู่ใน `vocab`) ในบทเดียวกันหรือวันก่อนหน้า
- ไฟล์ใน `content/lessons/` ต้องเป็นไฟล์ปกติชื่อ `day-XXX.json` เท่านั้น (ไม่มีโฟลเดอร์ย่อย ไฟล์ `.bak` หรือไฟล์อื่น), ไฟล์ใน `content/vocab/` ต้องเป็น `.json` เท่านั้น, ต้องมีโฟลเดอร์ `lessons/` และ `vocab/` และมีบทเรียนกับคำศัพท์อย่างน้อยอย่างละ 1
- ไฟล์ใน `content/checkpoints/` (ไม่มีโฟลเดอร์นี้หรือโฟลเดอร์ว่างได้ ไม่ใช่ error) ต้องเป็นไฟล์ปกติชื่อ `checkpoint-XXX.json` เท่านั้น และผ่านกฎกลุ่ม `checkpoint` ด้านล่าง
- ไฟล์ใน `content/jigsaw/` (ไม่มีโฟลเดอร์นี้ได้) ต้องเป็นไฟล์ปกติชื่อ `NNN-<word>.json` เท่านั้น ผ่าน schema ภาพ `n` และ `word` ในไฟล์ตรงกับชื่อไฟล์ ทั้งชุดเรียง `n` 1, 2, 3 … ไม่ข้ามไม่ซ้ำ และคำต้องเป็นคำใหม่ของบท `fromDay` จริง (กฎ `jigsaw` และ `jigsaw-lesson`, ดูหัวข้อ "ภาพจิ๊กซอว์")
- ไฟล์คำศัพท์ตรวจทีละคำ: คำที่ผิดจะถูกรายงานด้วยชื่อไฟล์ ลำดับ และ id ส่วนคำอื่นในไฟล์ยังถูกใช้ตรวจต่อ
- รันกับสำเนาอื่นได้ด้วย `pnpm content:validate <dir>` (ค่าเริ่มต้น `./content`)
- กฎเรื่องคำศัพท์ทั้งหมดอยู่ที่ [VOCABULARY.md หัวข้อ 6](VOCABULARY.md#6-กฎการตรวจ-pnpm-contentvalidate)

## กฎที่ตัวตรวจบังคับ

กฎชุดนี้อยู่ที่ `src/lib/content/rules/` (หนึ่งไฟล์ต่อหนึ่งกลุ่มกฎ) รันพร้อม `make validate` และบล็อก CI ตัวตรวจพิมพ์ปัญหาเป็นกลุ่มตามชื่อกฎ (`== rule taught-words (3) ==`) แต่ละบรรทัดบอกไฟล์ และ `[exercise id หรือ vocab id]` อ่านกฎเหล่านี้ก่อนเขียนบทเรียน

### `spell-word`: คำไหนเป็นข้อ `spell_word` ได้
ไฟล์ `src/lib/content/rules/spell-word.ts` (การตรวจว่าคำมีในคลังและสอนแล้วในบทเดียวกันหรือวันก่อนหน้า อยู่ในกฎเดิมของ `validate.ts`; schema ของคลังบังคับ IPA ทั้ง US/UK อยู่แล้ว และเสียงที่เล่นคือ `word` ของคำ)
- **คำตอบที่ถูก** = `word` ของคำ, `forms.usSpelling` / `forms.ukSpelling` ถ้ามี และคู่ UK/US ใน `src/lib/answers/spelling.ts` (colour = color) ไม่สนตัวพิมพ์เล็กใหญ่ ช่องว่าง และ `. ! ? ,` **เทียบเฉพาะตัวสะกด** (`normalizeAnswer` + คู่ UK/US เท่านั้น ไม่ใช้การพับของ `matchesAny`: ตัวเลข `11` ไม่ใช่ตัวสะกดของ eleven, รูปย่อไม่ใช่ตัวสะกดของคำเต็ม) รูปผันอื่น (พหูพจน์, อดีต) **ไม่ใช่**ตัวสะกดของคำ และค่าใน `forms` ที่ไม่ใช่ตัวอักษรล้วนไม่ถูกนับเป็นตัวสะกด เครื่องผู้เรียนและ server ตรวจจากรายการเดียวกัน (`acceptedSpellings`)
- error: `word` มีตัวพิมพ์ใหญ่ (Monday, Thailand, I): ตัวตรวจไม่สนตัวพิมพ์ จึงตรวจตัวพิมพ์ใหญ่ที่สำคัญไม่ได้
- error: `word` มีอย่างอื่นนอกจากตัวอักษร a–z กับช่องว่างเดี่ยว (o'clock, T-shirt, a.m.) คำสองคำใช้ได้ (ice cream, post office): ช่องว่างเป็นส่วนของตัวสะกด และช่องว่างซ้อนถูกปรับให้เหลือช่องเดียว
- error: คำสั้นกว่า 3 ตัวอักษร (คำใบ้ตอนไม่มีเสียงบอกตัวแรกกับจำนวนตัว จะไม่เหลืออะไรให้สะกด)
- error: คำเดียวกันถูกใช้เป็น `spell_word` สองข้อในบทเดียว
- warning: บทเดียวมี `spell_word` เกิน 3 ข้อ (`SPELL_WORD_MAX_PER_LESSON`; ตัวเลขนี้ปรับกับผู้เขียนเนื้อหาได้)
- ห้ามใช้ในแบบทดสอบประจำเดือน (กฎกลุ่ม `checkpoint` เดิม)

### `roleplay`: บทสนทนาตามบท (`turns`) ของข้อ `roleplay`
ไฟล์ `src/lib/content/rules/roleplay.ts`; ตัวเลขทั้งหมดอยู่ที่ `src/lib/answers/roleplay.ts` ที่เดียว (schema, สัญญา attempt, ตัวตรวจคำตอบ, ตัวเล่น และกฎนี้อ่านจากที่นั่น)
- **schema:** `turns` ไม่บังคับ (ไฟล์เก่าที่ไม่มียังโหลดได้ แต่ข้อนั้นเล่นไม่ได้) ถ้ามีต้องเป็น **3–5 ตา**; `partner.en` และ `sample.en` ห้ามว่าง; `sample.th` บังคับและต้องมีข้อความไทย; `partner.th` และ `hint` ไม่บังคับ ถ้ามีต้องมีข้อความไทย; `goals` 1–6 รายการ
- **`partner.en`, `sample.en` และ `hint.th` เป็นข้อความที่ผู้เรียนเห็น** (ไม่ถือเป็นข้อความสองภาษาแม้มีคำแปลกำกับ): กฎ `taught-words` (ใช้เฉพาะคำที่สอนแล้ว รวมคำอังกฤษที่แทรกใน `hint`), กฎไวยากรณ์ตามวัน (`grammar-not-yet`, `structure-not-yet`) และกฎข้อความอื่นทุกกฎอ่านผ่าน `learner-text.ts`; `scenario` และ `goals` ยังเป็นข้อความสองภาษาเหมือนเดิม
- error: `sample` ซ้ำกับประโยคของคู่สนทนาในตาเดียวกัน (ไม่สนตัวพิมพ์และเครื่องหมาย): ตัวอย่างต้องเป็นสิ่งที่ผู้เรียน**ตอบ**
- error: `sample.en` ยาวเกิน 200 ตัวอักษร (`MAX_ROLEPLAY_REPLY_CHARS`): ผู้เรียนพิมพ์ตามไม่ได้
- warning: ข้อในเฟส 3 (วัน 151 ขึ้นไป, `ROLEPLAY_TURNS_FROM_DAY`) ที่ไม่มี `turns`: ผู้เรียนจะเห็น "ยังไม่รองรับ"
- warning: `roleplay` ข้อที่สองขึ้นไปในบทเดียว (บทสนทนาใช้เวลาหลายนาที ให้มีบทละ 1 ข้อ)
- **ไม่ได้ตรวจ:** ตัวอย่างคำตอบทำได้ตาม `goals` จริงหรือไม่ (ต้องเข้าใจความหมาย เป็นหน้าที่ผู้เขียนและผู้ตรวจ ดู `docs/FINDINGS.md`)
- **คำตอบ:** `{ kind: "roleplay", turns: [{ mode: "spoken" } | { mode: "typed", text }], goals: boolean[] }` หนึ่ง attempt ต่อข้อ (ไม่ใช่ต่อตา): `turns[i]` บอกว่าตาที่ i ตอบด้วยเสียงหรือพิมพ์ (ข้อความที่พิมพ์ตัดช่องว่างหัวท้าย ไม่เกิน 200 ตัวอักษร), `goals[i]` คือเป้าหมายข้อที่ i ที่ผู้เรียนติ๊ก; เครื่องและ server ตรวจด้วย `gradeExercise` ตัวเดียวกัน: จำนวน `turns` และ `goals` ต้องเท่ากับของข้อในบท ไม่เช่นนั้นไม่ถูกเก็บ (`kind_mismatch`); `correct` = ติ๊กครบทุกเป้าหมาย; ข้อความที่พิมพ์เก็บเป็นข้อมูลล้วน ๆ และแสดงเป็นข้อความเสมอ (ไม่เป็น HTML)
- ห้ามใช้ในแบบทดสอบประจำเดือน (กฎ `checkpoint`)

### `use-in-sentence`: ประโยคตัวอย่าง (`samples`) ของข้อ `use_in_sentence`
ไฟล์ `src/lib/content/rules/use-in-sentence.ts` (การตรวจว่าคำมีในคลังและสอนแล้วในบทเดียวกันหรือวันก่อนหน้า อยู่ในกฎเดิมของ `validate.ts`)
- **schema:** `samples` ไม่บังคับ (บทเก่าที่ไม่มียังใช้ได้) ถ้ามีต้องเป็น 1–2 รายการ `{ en, th }` และ `th` ต้องมีข้อความไทย
- **`samples[].en` เป็นข้อความอังกฤษที่ผู้เรียนเห็น** เหมือน `text` / `sampleAnswer`: กฎ `taught-words` (ใช้เฉพาะคำที่สอนแล้ว), กฎไวยากรณ์ตามวัน (`grammar-not-yet`, `structure-not-yet`) และกฎข้อความอื่นทุกกฎอ่านมันผ่าน `learner-text.ts`
- error: ตัวอย่างไม่มีรูปใดของคำเป้าหมาย หรือมีน้อยกว่า 3 คำ (ตรวจด้วย `checkSentence` ตัวเดียวกับที่ตัวเล่นและ server ใช้กับประโยคของผู้เรียน: ตัวอย่างต้องผ่านเกณฑ์เดียวกับที่ขอจากผู้เรียน)
- error: ตัวอย่างสองประโยคเหมือนกัน; คำเดียวกันเป็น `use_in_sentence` สองข้อในบทเดียว
- error: ข้อที่ไม่มี `samples` (ทุกวัน) และตัวอย่างของคำในคลังที่ตัวเล่นจะแสดงแทน (`examples` สองประโยคแรก, `MAX_MODEL_SENTENCES`) ไม่ผ่าน `checkSentence`: ไม่มีรูปของคำ หรือมีน้อยกว่า 3 คำ แก้โดยใส่ `samples` ให้ข้อนั้น หรือแก้ตัวอย่างในคลัง
- warning: ข้อในเฟส 3 (วัน 151 ขึ้นไป, `USE_IN_SENTENCE_SAMPLES_FROM_DAY`) ที่ไม่มี `samples`: ผู้เรียนจะเห็นตัวอย่างของคำในคลัง ซึ่งมักไม่ได้ใช้โครงสร้างของบท
- **"รูปของคำ" ที่นับ** (`sentenceForms` ใน `src/lib/answers/sentence-check.ts`, จาก `usageForms` ของ `lexicon.ts`): `word`, รูปใน `forms` ของคำ, และ -s / -es / -ing / -ed ปกติ รวมรูปที่ซ้ำพยัญชนะท้ายของกริยา (winning, planned), สะกดอีกแบบของคำ (`usSpelling` / `ukSpelling`) ที่ผันแบบเดียวกับหัวคำ (colors, centers, grayer) และรูปไม่ซ้ำ l แบบอเมริกันของกริยาหลายพยางค์ที่ลงท้ายสระ + l เมื่อคลังเก็บรูปซ้ำ l (travelled → traveled, traveling; ไม่ทำกับกริยาอื่น: hopped ไม่ทำให้ hoped นับเป็น hop) ไม่สนตัวพิมพ์เล็กใหญ่ และมองผ่าน `'s` ท้ายคำ (my friend's) **รูปปฏิเสธ n't และ cannot นับเป็นกริยาช่วยของมัน** (รายการปิด `NEGATIVES`: can't / cannot → can, won't → will, shan't → shall, don't / doesn't / didn't → do / does / did, mustn't, shouldn't, couldn't, wouldn't, haven't / hasn't / hadn't, isn't / aren't / wasn't / weren't; เครื่องหมาย `'` และ `’` เหมือนกัน; isn't นับเป็น be เพราะคลังเก็บ is เป็นรูปของ be) **ไม่นับ:** ตัวเลข (`11` ไม่ใช่ eleven), รูปย่อกับสรรพนาม (`I'm` ไม่มี am; `'s` และ `'d` กำกวมจึงไม่คลาย), คำช่วยของรูปสองคำ (`more` ของ more delicious), เครื่องหมาย `gradable: "no"`, คำที่มีคำนั้นซ่อนอยู่ข้างใน (visitors ไม่ใช่ visit) คำสองคำ (get up, post office) ต้องมี**ทั้งสองคำ**ในประโยค (คำหลักผันได้ อีกคำตามที่เขียน อยู่ห่างกันได้) **ข้อจำกัดที่รู้ (ไม่มี AI):** คำที่สะกดเหมือนกันแต่คนละความหมายนับว่ามี (can กระป๋อง / can สามารถ; left ของ leave / left ซ้าย) จึงควรเลี่ยงคำแบบนี้เป็นคำเป้าหมาย
- **คำตอบ:** `{ kind: "self", rating, text }` `text` คือประโยคที่ผู้เรียนพิมพ์ (ตัดช่องว่างหัวท้าย, ไม่เกิน 500 ตัวอักษร `MAX_SENTENCE_CHARS`) server ตรวจด้วย `checkSentence` เดียวกันก่อนเก็บ ประโยคที่ไม่ผ่านไม่ถูกเก็บ (`kind_mismatch`) ข้อความเก็บเป็นข้อมูลล้วน ๆ และแสดงเป็นข้อความเท่านั้น (ไม่เคยเป็น HTML)
- ห้ามใช้ในแบบทดสอบประจำเดือน (กฎกลุ่ม `checkpoint` เดิม)

### `taught-words`: ใช้เฉพาะคำที่สอนแล้ว
- **ประโยคตัวอย่างของคำ (`examples[].en`)** ใช้ได้เฉพาะคำที่สอนแล้ว *ภายในวันเดียวกับที่คำนั้นถูกสอน* หรือก่อนหน้า
- **ข้อความอังกฤษที่ผู้เรียนเห็น/ได้ยินใน exercise** (`text`, `audioText`, `lines`, `prompt`, `sampleAnswer`, `samples[].en`, `choices`, `answer`, เฉลยแรกของ `translate_th_en`) ใช้ได้เฉพาะคำที่สอนภายในวันของบทนั้นหรือก่อนหน้า
- รูปผันถือเป็นคำเดียวกัน: พหูพจน์/`-s`/`-es`/`-ing`/`-ed` ปกติ รูปใน `forms` ของคำ (`am / is / are` ของ `be`) และคำย่อ (`I'm` = I + am) `Sam's` นับเป็น `Sam`
- **ได้รับยกเว้น:** คำใน `src/lib/content/rules/allowlists.ts`: `FUNCTION_WORDS` (a, an, the, and, or, of, to, at, baht; `but` เป็นรายการคำ `v-but` สอนวัน 40), `A1_WORDS_WITHOUT_ENTRY_YET` (I, you, it, this, that, my, your, what, who, have, too: คำ A1 ที่ยังไม่มี entry), `NUMBER_WORDS_WITHOUT_ENTRY` (11–19 และสิบๆ), `PROPER_NAMES`, ตัวอักษร a–z, และ `USED_BEFORE_TAUGHT` (คำที่มี entry แต่เนื้อหาใช้ก่อนวันสอน: คำ → วันสุดท้ายที่ยังใช้ได้ เช่น `is: 7`) คำที่อธิบายไทยไว้ใน `glossary` ของบทอ่านนั้น ข้อความ `{ en, th }` ที่มีไทยกำกับ (`question`, `scenario`, `goals`), `prompt` ของ `free_write`/`use_in_sentence` (instruction ไทยบอกงานซ้ำอยู่แล้ว) และคำฝึกเสียงล้วน (`phoneme_intro.examples`, `minimal_pair`)
- รายการใน `allowlists.ts` ต้อง **หดลง**: เทสต์ `allowlists.stale.test.ts` ล้มเมื่อคำในรายการ (ยกเว้นชื่อและตัวอักษร) มี entry ในคลังแล้ว หรือเมื่อคำใน `USED_BEFORE_TAUGHT` ไม่มี entry, ไม่ถูกใช้ก่อนวันสอนอีกแล้ว หรือวันจำกัดไม่ตรงกับการใช้จริง ห้ามเพิ่มคำเพื่อให้ผ่านโดยไม่คิด: สอนคำก่อน หรือเขียนประโยคใหม่

```
ERROR content/lessons/day-009.json [d009-speak-02]: uses words not taught by day 9: "count" in prompt. Teach the word earlier, rewrite the text, or (names, function words) add it to src/lib/content/rules/allowlists.ts.
ERROR content/vocab/oxford-3000/a1.json [v-fine]: examples[1] "My dog is fine." uses words not taught by day 2 (the day v-fine is first taught): "dog". ...
```

### `cast-props` (warning): ของของตัวละครมีสีเดียวตลอดสัปดาห์
ภายในสัปดาห์เดียวกัน เจ้าของคนเดียวกัน + สิ่งของเดียวกันต้องมีสีเดียวกัน ถ้าพบสองสี **เตือน (warning)** ระบุทั้งสองตำแหน่ง (ใช้ warning เพราะตัวละครซื้อของใหม่ได้ เช่น แนนซื้อกระเป๋าสีชมพูวัน 26) สีมาจากรายการปิด `COLOUR_WORDS` (คำสีในคลังคำ; `grey`=`gray`) รูปที่อ่านได้แน่:
- `Nan's umbrella is orange` · `Nan has a green umbrella` (รวมรายการ `a red bag, a blue pen and an orange umbrella`)
- `I am Nan. I have a green umbrella` / `My bag is brown` / `My pink bag is new` เมื่อข้อความมีผู้พูดชื่อเดียว (`I am Nan`) หรือใช้ป้ายบทสนทนา `Nan: My bag is pink.`

**ตรวจไม่ได้:** `I have an umbrella. It is orange.`, `Her/His bag is brown` (ต้องอ้างถึงสรรพนาม), นามพหูพจน์ที่ไม่มีเจ้าของ (`The chairs are white`), นามที่มี adjective คั่น (`Nan's big bag is red`), ของของ `we`

```
WARN content/lessons/day-028.json [d028-read-01]: "Nan"'s umbrella has two colours in days 22-28: orange in content/lessons/day-023.json [d023-read-01] text ("Nan's umbrella is orange") but green in content/lessons/day-028.json [d028-read-01] text ("I have a green umbrella"). Within one week a character's thing keeps its colour: change one of them (or use another noun or name if these are different things).
```

### `grammar-not-yet`: รูปคำที่ต้องใช้ไวยากรณ์ที่ยังไม่สอน
`taught-words` ถือว่ารูปผันเป็นคำเดียวกับคำที่สอน (`lives` = `live`) ซึ่งถูกสำหรับคำถามว่า "ผู้เรียนเคยเจอคำนี้หรือยัง" แต่ไม่รู้ว่า `He lives ...` ต้องใช้ -s บุรุษที่สามของ Present Simple ที่หลักสูตรสอนสัปดาห์ 6 (วัน 36–42) จึงแยกเป็นกฎของตัวเอง (เป็นประตูไวยากรณ์ "รูปนี้ใช้ได้ตั้งแต่วันไหน" พร้อมคำแนะนำของตัวเอง ไม่ปนกับเรื่องคำศัพท์) ตารางอยู่ที่ `GRAMMAR_NOT_BEFORE` ใน `src/lib/content/rules/grammar-not-yet.ts` (รูป → วันแรกที่ใช้ได้ ตาม `docs/CURRICULUM.md` หัวข้อ 4):
- `has` ไม่ก่อนวัน 29 (สัปดาห์ 5 have/has); `does`, `goes` ไม่ก่อนวัน 36
- รูป -s บุรุษที่สามที่สร้างจากกริยา (`pos: verb`) ทุกคำในคลังคำ (`lives`, `loves`, `works`, ...) ไม่ก่อนวัน 36 ข้ามคำที่มี entry เป็นคำนามด้วย (`play`) และรูปที่ตามหลัง determiner/เลข (`their lives`, `two works` อ่านเป็นคำนาม)
- `do not` / `don't` (ปฏิเสธด้วย do) ไม่ก่อนวัน 36 (Present Simple) ส่วนคำถาม `Do you ...?` / `How do you spell it` ใช้ได้ตั้งแต่วัน 5
- ไม่สร้างรูปที่เป็นคำในตัวเอง (`thanks` ไม่ใช่ -s ของ `thank`) หรือที่เป็นคำในคลัง/รายการยกเว้นอยู่แล้ว
- `but` ไม่ก่อนวัน 36 เป็น **warning** เพราะหลักสูตรยังไม่ระบุวันของ `but` (36 เป็นค่าชั่วคราว รอเจ้าของหลักสูตรตัดสิน) รายการอื่นเป็น **error**
- ตรวจข้อความอังกฤษที่ผู้เรียนเห็นหรือได้ยินทุกช่อง รวม `accept` ทุกรายการของ `translate_th_en`/`dictation`/`arrange_words` (ฟังก์ชัน `checkedEnglish`; ไม่รวมคำฝึกเสียงและข้อความคำถามที่มีคำแปลไทยกำกับ) และ `examples` ของคำ (ที่วันที่สอนคำนั้น)
- **ยกเว้นเมื่อ** `glossary` ของ `read_passage` ในข้อนั้นอธิบายรูปนั้นไว้ (คำ → คำแปลไทย) ไม่มี allow-list อื่น

```
ERROR content/lessons/day-019.json [d019-read-01]: text "My mother lives in Bangkok." uses a form of a grammar point not taught yet by day 19: "lives" is the third-person -s form of "live"; first allowed on day 36. Rewrite the sentence with I / you / we / they and the base verb (for example "They live in Bangkok"), or explain the form in the `glossary` of a read_passage.
```

### `grammar_note`: การ์ดอธิบายไวยากรณ์ (ไม่ตรวจคะแนน)
การ์ดสอนไวยากรณ์ของวันที่เริ่มใช้รูปไวยากรณ์ใหม่ (ตัดสินใจโดยเจ้าของ 2026-11-28: อธิบายเป็นการ์ดของตัวเอง ไม่ฝังไว้ในคำสั่งของข้อฟัง) โครงสร้างเหมือน `phoneme_intro`: แสดง ไม่มีคำตอบ ไม่บันทึก attempt ไม่ติดรอบแก้ตัว (`UNGRADED_TYPES`)
- `titleTh` (ภาษาไทย, จำเป็น), `bodyTh` (คำอธิบายภาษาไทยล้วน, จำเป็น), `instruction` เหมือนข้ออื่น
- `table?`: แถวของเซลล์ (`string[][]`) **แถวแรกเป็นหัวตารางเสมอ** (การ์ดวาดแถวแรกเป็นหัวตาราง) และต้องเขียนเป็นภาษาไทยทุกเซลล์ (ตัวตรวจ `grammar-note` เป็น error) ทุกแถวมีจำนวนเซลล์เท่ากัน เซลล์ว่างไม่ได้ (ใส่ `-`) เช่น `[["I / you / we / they", "like"], ["he / she / it", "likes"]]` **เซลล์หัวตารางเขียนเป็นภาษาไทย** (เช่น `ประธาน`, `กริยา`) เซลล์ที่ไม่มีตัวอักษรไทยถือเป็นภาษาอังกฤษและถูกตรวจโดย `taught-words`/`grammar-not-yet`
- `examples`: 1–6 รายการ `{ en, th }` เสียงอ่านของ `en` สร้างแบบเดียวกับประโยคตัวอย่างอื่น (ผู้เล่นเรียก TTS ด้วยข้อความ `en` ทีละประโยค)
- `structures`: id ของโครงสร้างไวยากรณ์ที่การ์ดอธิบาย (อย่างน้อย 1) ต้องเป็น key ของ `GRAMMAR_STRUCTURES` ใน `src/lib/content/rules/grammar-not-yet.ts`: `has` (วัน 29), `third-person-s`, `es-ending`, `do-does-question`, `do-not`, `but` (วัน 36), `frequency-adverb` (วัน 44: always, usually, often, sometimes, never), `clock-time` (วัน 50: o'clock), `time-prepositions` (วัน 51: at / on / in; ไม่มีประตูคำ ตัวตรวจเห็นเฉพาะเมื่อมีการ์ด), `going-to` (วัน 99: am / is / are + going to + กริยาเดิม), `going-to-question` (วัน 100: คำถาม ปฏิเสธ คำตอบสั้นของ going to), `infinitive-want` (วัน 101: want / need / like / hope / hate / love + to + กริยาเดิม; going to + สถานที่ เป็น present continuous ของ go และไม่ถูกตรวจ), `comparative` (วัน 92: รูป -er ของคำคุณศัพท์ใน bank ที่ลงรายการ `forms.comparative` และ than), `comparative-more` (วัน 93: more + คำคุณศัพท์ยาว, better than, worse), `will` (วัน 107: will / won't / 'll ทำนาย สัญญา ตัดสินใจตอนพูด; กับชื่อคนเขียนเต็ม Leo will ไม่ใช้ Leo'll เพราะการตรวจคำตอบไม่เทียบให้), `there-is-are` (วัน 120: there is / there are, Is there ...?), `some-any` (วัน 121: some / any; ประตูคำ any), `much-many` (วัน 122: much / many / a lot of; ประตู much + นาม และ How much + นาม ส่วน many เป็นคำเก่าตั้งแต่วัน 19), `question-words` (วัน 134: ลำดับคำถาม), `which-whose` (วัน 135: ประตูคำ which, whose), `how-questions` (วัน 136: how far / long / often ไม่มีประตูคำเพราะใช้มาแล้ว), `prepositions-place` (วัน 141: ประตูคำ front / across / over และ next to), `directions` (วัน 142: ประตูคำ along / through / into / down / straight), `should` (วัน 113: should / shouldn't คำแนะนำ), `must` (วัน 114: must / mustn't กฎ ห้าม), `have-to` (วัน 115: have / has / had to + กริยาเดิม รวม don't have to; ตัวตรวจเห็นเฉพาะ have to + กริยาของ bank), `superlative` (วัน 106 ตามแผน: รูป -est, most + คำคุณศัพท์, best; ยังห้ามใช้ก่อนวันนั้น), `can-ability` (วัน 85: can / can't + กริยาเดิม), `can-request` (วัน 86: Can I / Can we / Can you ... please / Could ขอร้องและขออนุญาต; ตัวตรวจแยกคำถามความสามารถ "Can you swim?" ออกจากคำขอ), `present-continuous` (วัน 64: am / is / are + verb-ing; ตัวตรวจประตูรูป -ing ของกริยาทุกตัวใน bank เฉพาะที่ตามหลัง am/is/are/not และ raining, snowing), `continuous-question` (วัน 65: คำถาม คำตอบสั้น และปฏิเสธของ continuous; ไม่มีประตูคำ), `past-be` (วัน 71: was / were / wasn't / weren't), `past-regular` (วัน 72: รูป -ed ของกริยาทุกตัวใน bank), `past-did` (วัน 73: did / didn't), `past-irregular` (วัน 78: รูปอดีตไม่ปกติ went, had, saw, bought ... ตามรายการ `IRREGULAR_PAST`; ห้ามใช้ในข้อความที่ผู้เรียนเห็นจนถึงสัปดาห์ 12; คำตอบสำรอง `accept` ใช้ได้แต่ต้องเป็นอังกฤษที่ถูกต้อง); **ตั้งแต่สัปดาห์ 12 ประตูเป็นรายรูป** `IRREGULAR_PAST_DAYS` บอกวันที่แต่ละรูปเริ่มใช้ได้ (ชุดที่ 1 วัน 78: went had saw came ate drank took bought; ชุดที่ 2 วัน 79: made gave wrote met ran swam said paid; วัน 81: drove rode slept sat stood; วัน 82: found wore sang; วัน 89 (สัปดาห์ 13): got up, woke up, drew, sold, taught, spoke; `left` ไม่ถูกตรวจเพราะเป็นคำคุณศัพท์ด้วย) ส่วน read / put / cost ที่สะกดเหมือนเดิมถูกตรวจเมื่อประโยคเดียวกันมี yesterday / last / ago (ใช้ได้ตั้งแต่วัน 79) รายการคำล้วนที่คั่นด้วยจุลภาคใน `repeat_after_me` ("Walked, looked, played, called.") ถือเป็นคำฝึกเสียง ไม่ตรวจประตูไวยากรณ์
- **ตำแหน่ง:** เป็นข้อ **แรก** ของ section ที่ไม่ใช่ `pronunciation` (listening / speaking / reading / writing) และมีได้ **1 การ์ดต่อ section** (หลาย section ในบทเดียวมีการ์ดของตัวเองได้ เช่น วัน 37 มีการ์ดคำถามด้วย does ก่อนข้อฟัง และการ์ด `don't` ก่อนข้อเขียน) แต่ structure หนึ่งอยู่ได้ในการ์ดเดียวของบท และไม่เร็วกว่าวันที่หลักสูตรสอน (`GRAMMAR_STRUCTURES[id].day`) เหตุผล: ผู้เรียนอ่านคำอธิบายก่อนฝึก (เหมือน `phoneme_intro` ที่เปิด section) และ section เสียงนับแท็กเสียง
- **กฎที่ใช้กับการ์ด:** (1) `taught-words`: ประโยค `examples[].en` และเซลล์ตารางภาษาอังกฤษต้องใช้เฉพาะคำที่สอนถึงวันนั้น (2) `grammar-not-yet`: รูปไวยากรณ์ที่การ์ดระบุใน `structures` ใช้ได้ในการ์ดนั้นเองแม้ยังไม่ถึงวันเปิด (และที่อื่นในบทยังต้องรอวันเปิด) (3) `grammar-note` และ `grammar-note-required` ด้านล่าง
- **แนวทางเขียนการ์ด (template, ตัดสินใจ 2026-11-29):** `titleTh` บอกกฎใน ≤ 8 คำพร้อมรูปอังกฤษ; `bodyTh` ≤ ~350 ตัวอักษร (5–6 บรรทัดบนมือถือ) เรียงตามลำดับ (1) ใช้เมื่อไร (2) กฎ พร้อมตัวอย่างในบรรทัดไม่เกิน 2 (3) ข้อผิดพลาดที่พบบ่อยเป็น ผิด ✗ → ถูก ✓ (4) การออกเสียง (ถ้ามี) เป็น IPA ห้ามถอดเสียงไทยที่อาศัยตัวสะกด ซ/ส เพราะอ่านเป็น /t/; ศัพท์ไวยากรณ์ (ประธาน, กริยา, กริยาหลัก) ใส่คำอธิบายในวงเล็บครั้งแรกที่ปรากฏในหลักสูตร (การ์ดวัน 29) หลังจากนั้นใช้เปล่าได้; `table` 2–3 คอลัมน์ ≤ 6 แถว หัวตารางเป็นภาษาไทย; `examples` 3–5 ประโยคจากตัวละครและคำที่สอนแล้ว ใส่ประโยคคำถามหรือปฏิเสธเฉพาะเมื่อการ์ดนั้นสอน; ห้ามสอนซ้ำเรื่องของการ์ดก่อนหน้า ใช้คำชี้ 1 บรรทัดแทน (ทบทวน: …) ตัวตรวจ `grammar-note-length` เตือนเมื่อ `bodyTh` > 400 ตัวอักษร หรือ `table` > 6 แถว (นับรวมหัวตาราง)
- Player: การ์ดจริง `GrammarNote.tsx` (ป้าย "ไวยากรณ์", ชื่อเรื่อง, เนื้อหาแยกย่อหน้าตามบรรทัด, ตาราง, ตัวอย่างพร้อมปุ่มเสียง, "ถัดไป"; ดู `docs/FEATURE_MAP.md`)

#### กล่องสำนวน (idiom box, เฟส 4): `grammar_note` ที่ `structures` เป็น `["idiom"]`
ตาม CURRICULUM 7 (อนุมัติแล้ว): สำนวนเป็น **กล่องสั้นสัปดาห์ละ 2 สำนวน** ในวันหัวข้อ ไม่แยกเป็นสัปดาห์ และ **ไม่อยู่ในคลังคำ** (ไม่ใส่ใน `vocab` ของบท ไม่เข้าบัตรทบทวน SRS) ใช้ schema เดิมของ `grammar_note` ทั้งหมด (ไม่มี field ใหม่ ไฟล์เดิมใช้ได้เหมือนเดิม) ต่างกันที่ `structures: ["idiom"]` (`IDIOM_STRUCTURE`, `isIdiomNote` ใน `schema.ts`) Player ใช้การ์ดเดียวกัน ป้ายเปลี่ยนจาก "ไวยากรณ์" เป็น **"สำนวน"** (สีและรูปแบบเดิม) ตัวอย่างมีปุ่ม "ฟัง" / "ฟังช้า" เหมือนการ์ดไวยากรณ์

วิธีเขียน:
- `structures`: `["idiom"]` เท่านั้น (ห้ามรวมกับ id ไวยากรณ์ ถ้าวันนั้นมีการ์ดไวยากรณ์ด้วยให้แยกเป็นอีกการ์ด)
- `table` (จำเป็น): แถวแรกเป็นหัวตารางภาษาไทย `["สำนวน", "ความหมาย"]` แล้ว **1–2 แถว** แถวละสำนวน `[สำนวนอังกฤษ (ไม่มีอักษรไทย), ความหมายภาษาไทย]` ทุกแถวมี 2 เซลล์
- `examples`: **1 ประโยคต่อสำนวน เรียงตามตาราง** ประโยคต้องใช้สำนวนนั้น คำแรกของสำนวนเปลี่ยนรูปได้ (`break the ice` → `broke the ice`) สรรพนามเปลี่ยนตามผู้พูดได้ (`make up your mind` → `made up my mind`) และ `someone` / `something` แทนคำใดก็ได้ 1 คำ
- `titleTh` สั้น ๆ (เช่น "สำนวนประจำสัปดาห์"), `bodyTh` 1–2 บรรทัดว่าใช้เมื่อไร (ทางการ/กันเอง) ใช้ขีดจำกัดของ `grammar-note-length` เดิม (เกิน 400 ตัวอักษรเป็น error)
- **คำที่ใช้ได้:** ตัวอย่างใช้ได้เฉพาะคำที่สอนแล้ว **บวกคำของสำนวนเอง** (และรูป -s / -es / -ed / -d / -ing ของคำเหล่านั้น) ข้อยกเว้นนี้ใช้ **ในกล่องนั้นเท่านั้น** ข้ออื่นในบทที่ใช้คำของสำนวนยังต้องเป็นคำที่สอนแล้ว (รูปอดีตไม่ปกติ เช่น `broke` ต้องเป็นคำที่สอนแล้ว)
- **ตำแหน่ง:** section ใดก็ได้ที่ไม่ใช่ `pronunciation` และ **ไม่ต้องเป็นข้อแรก** (ไม่ได้อธิบายแบบฝึกที่ตามมา) วางไว้ใกล้ข้อที่เข้ากับหัวข้อ
- **ไม่ใช่การ์ดไวยากรณ์:** ไม่มีประตู (`GRAMMAR_STRUCTURES` ไม่มี `idiom`), ไม่นับในเกณฑ์ "การ์ดใหม่ไม่เกิน 2 ต่อสัปดาห์" ของ CURRICULUM, ไม่ทำให้บทเป็น "วันไวยากรณ์" (`new-words-per-day` ยังให้สอนได้ 12 คำ), ไม่เกี่ยวกับ `grammar-note-required`
- จำนวน: กล่องละ 1–2 สำนวน, **ไม่เกิน 1 กล่องต่อบท และ 2 กล่องต่อสัปดาห์** (warning `idiom-note-count`)

```json
{
  "id": "d281-read-02", "type": "grammar_note",
  "instruction": { "th": "อ่านสำนวนแล้วฟังตัวอย่าง", "en": "Read the idioms and listen to the examples" },
  "titleTh": "สำนวนประจำสัปดาห์",
  "bodyTh": "สำนวนคือกลุ่มคำที่ความหมายไม่ตรงกับคำแปลทีละคำ ใช้บ่อยในการพูดแบบเป็นกันเอง",
  "table": [["สำนวน", "ความหมาย"], ["piece of cake", "ง่ายมาก"], ["break the ice", "ทำลายความอึดอัดตอนเริ่มคุย"]],
  "examples": [
    { "en": "The test was a piece of cake, so I finished early.", "th": "ข้อสอบง่ายมาก ฉันเลยทำเสร็จเร็ว" },
    { "en": "At the party, Leo told a funny story to break the ice.", "th": "ที่งานเลี้ยง ลีโอเล่าเรื่องตลกเพื่อละลายความอึดอัดตอนเริ่มคุย" }
  ],
  "structures": ["idiom"]
}
```

### `grammar-note`: โครงสร้างของการ์ด
**error** (ตรวจโครงสร้างล้วน ไม่มีทางผิดพลาด): id ใน `structures` ต้องมีใน `GRAMMAR_STRUCTURES` (ข้อความบอก id ที่ใช้ได้ทั้งหมด), structure ต้องไม่ถูกสอนก่อนวันของมัน (การ์ดนำรูปเข้ามาก่อนวันไม่ได้: `structure "has" is not taught before day 29`), การ์ดต้องเป็นข้อแรกของ section, ไม่อยู่ใน section `pronunciation`, structure หนึ่งอยู่ในการ์ดเดียวของบท (`list a structure in only one grammar_note per lesson`), และทุกแถวของ `table` มีจำนวนเซลล์เท่าแถวแรก

```
ERROR content/lessons/day-036.json [d036-read-01]: structures: "third-person" is not a grammar structure id. Use one of: has, third-person-s, es-ending, do-does-question, do-not, but (the table GRAMMAR_STRUCTURES in src/lib/content/rules/grammar-not-yet.ts; add the structure there first if it is new).
```

### `idiom-note` และ `idiom-note-count`: กล่องสำนวน
`idiom-note` (**error**, `src/lib/content/rules/idiom-note.ts`): `structures` มีแค่ `["idiom"]`, มี `table`, ทุกแถว 2 เซลล์, หลังหัวตารางมี 1–2 แถว, เซลล์สำนวนไม่มีอักษรไทย, เซลล์ความหมายมีอักษรไทย, จำนวน `examples` เท่าจำนวนสำนวน และตัวอย่างที่ i ใช้สำนวนที่ i (ดูกติกาการเปลี่ยนรูปข้างบน) `idiom-note-count` (**warning**): กล่องที่ 2 ในบทเดียวกัน หรือกล่องที่ 3 ในสัปดาห์เดียวกัน (`week` ของบท) `grammar-note` ยังใช้กับกล่อง: ห้ามอยู่ใน `pronunciation` และหัวตารางเป็นภาษาไทย

```
ERROR content/lessons/day-281.json [d281-read-02]: examples[0] "We told jokes to break the ice." does not use its idiom "piece of cake" (examples follow the table order, one per idiom). Use the idiom in the sentence; only its first word may change form (break the ice -> broke the ice).
```

### `grammar-not-yet`: คำตอบสำรองไม่ถูกตรวจประตูไวยากรณ์
คำตอบที่ยอมรับเพิ่มเติม (extra accept) ไม่เคยแสดงเป็นเฉลยให้ผู้เรียน มีไว้กันไม่ให้ผู้เรียนที่รู้มากกว่าถูกตัดว่าผิด จึง **ไม่ถูกตรวจประตูไวยากรณ์ทุกประตู** (ทั้งบทเรียนและ checkpoint) และ `grammar-note-required` ก็ไม่นับ เฉลยที่ผู้เรียนเห็นยังถูกตรวจเต็ม: `answer` ของ `arrange_words`, `audioText` ของ `dictation`, `accept[0]` ของ `translate_th_en` (และ `answer` ของ `fill_blank`) ส่วน `accept` ของ `dictation` / `arrange_words` ทุกรายการ และ `accept[1..]` ของ `translate_th_en` เป็นคำตอบสำรอง ฟังก์ชัน `isExtraAccept` ใน `grammar-not-yet.ts` กำหนดเรื่องนี้ที่เดียว (ตัวตรวจ `taught-words` ยังตรวจคำตอบสำรองเหมือนเดิม)

### กฎเพิ่มจากรีวิวสัปดาห์ 10 (PR #63)
- `try-on` (error): `try / tries / trying / tried` + คำเสื้อผ้า (shirt, dress, skirt, shoes, jacket, coat, hat ...) ต้องมี `on` ("Nan tries on a red skirt"); try กับอาหารหรือสิ่งของไม่ต้องมี on ตรวจข้อความอังกฤษที่ผู้เรียนเห็น คำตอบ `accept` ทุกรายการ และตัวอย่างของคำ
- `strict-contraction` (warning): `translate_th_en` ที่เป็น `strict` และ `accept` มี "ชื่อ/สรรพนาม + am/is/are (not)" ต้องมีรูปย่อ (Leo's, I'm, isn't) ในรายการด้วย ไม่เช่นนั้นให้เอา `strict` ออก (strict ปิดการเทียบรูปย่อ)
- `stative-continuous` (warning): กริยาสถานะ/สำเร็จ (find, know, like, want, need, love, hate, cost, understand, believe) ไม่ใช้กับ am/is/are + -ing (ไม่รวม have เพราะกำกวม)
- `grammar-note-length`: `bodyTh` เกิน 400 ตัวอักษรเป็น **error** (เดิม warning); ตารางเกิน 6 แถวและ "ผิดบ่อย" ที่ไม่มี ✓ ยังเป็น warning

### กฎเพิ่มจากรีวิวสัปดาห์ 11 (PR #65)
- `tenseless-past-prompt` (warning): `translate_th_en` ที่เฉลยแรก (`accept[0]`) เป็นอดีต (was/were/did/รูป -ed/รูปอดีตไม่ปกติ) แต่คำสั่งภาษาไทยไม่มีคำบอกอดีต (`PAST_MARKERS`: เมื่อวาน, เมื่อคืน, เมื่อก่อน, ที่แล้ว, วันก่อน/สัปดาห์ก่อน/เดือนก่อน/ปีก่อน; "แล้ว" เดี่ยว ๆ ไม่นับ) ภาษาไทยไม่มีกาล ผู้เรียนที่แปลเป็นปัจจุบันถูกต้องจะถูกตัดผิด ให้ใส่คำบอกอดีตในประโยคไทยและคำบอกเวลาที่ตรงกันในเฉลย ไม่ใช่รับคำตอบปัจจุบัน
- `bath-vowel` (error): คำชุด BATH (last, class, glass, pass, past, bath, path, ask, answer, after, afternoon, dance, chance, plant, half, laugh, aunt, fast ...) ต้องมี /ɑː/ ใน `ipa.uk` ไม่ใช่ /æ/ (สำเนียงอเมริกันคง /æ/)
- `grammar-not-yet` ตรวจ `title.en` และ `objectives[].en` ของบทเรียนด้วย (บทเรียนที่มีการ์ดของโครงสร้างนั้นใช้รูปนั้นในวัตถุประสงค์ได้) รายการคำคั่นด้วยจุลภาค/ขีดหลังเครื่องหมาย `:` ที่มีตั้งแต่ 3 ตัวคั่นขึ้นไป ("Say the -ed endings: walked, played, called, looked") ถือเป็นคำฝึกเสียง ไม่ตรวจ

### กฎเพิ่มจากสัปดาห์ 12 (อดีตไม่ปกติ)
- `wrong-past-form` (error): กริยาที่มีอดีตไม่ปกติต้องไม่มีรูป -ed ("goed", "eated", "buyed", "haved") ในข้อความอังกฤษใดที่ผู้เรียนเห็น รวมคำตอบ `accept` และตัวอย่างของคำ และ entry ของกริยาในรายการ `IRREGULAR_BASES` ต้องลง `forms.past` ที่ถูกต้อง (ตัวนี้เองที่ทำให้ตัวสร้างรูป -ed ไม่สร้าง "goed" เป็นรูปที่ถูก)
- `did-past` (error): หลัง did / didn't ภายใน 3 คำในประโยคเดียวกัน ห้ามมีรูปอดีต (Did you went? I didn't visited) การ์ดแสดงคำผิดเป็น ✗ ในข้อความไทยซึ่งกฎนี้ไม่อ่าน

### กฎเพิ่มจากรีวิวสัปดาห์ 12 (PR #67)
- `literal-escape` (error): ข้อความใดของบทเรียน checkpoint หรือ vocab ที่มีตัวอักษร `\` ตามด้วย `n` หรือ `t` (เขียนซ้อน `\\n` ในไฟล์) จะแสดงบนจอเป็น "\n" ต้องใช้ตัวขึ้นบรรทัดจริง
- `cast-fixed-facts` (warning): ข้อเท็จจริงถาวรของตัวละครในตาราง `FIXED_FACTS` (แดนดื่มกาแฟ โรสดื่มชา) ประโยคที่มีชื่อเดียว ไม่ปฏิเสธ ไม่ใช่คำถาม และให้คนนั้นดื่ม/มีเครื่องดื่มที่ผิด จะถูกเตือน (กฎ cast-facts เทียบแค่คำกล่าวในสัปดาห์เดียวกัน จึงบอกไม่ได้ว่าอะไรคือความจริงถาวร)
- `irregular-form-practice` (warning): ทุกรูปใน `IRREGULAR_PAST_DAYS` ที่วันสอนมีบทเรียน ต้องปรากฏอย่างน้อย 3 ครั้งในสัปดาห์เดียวกัน (ไม่นับตัวเลือก คำถาม และการ์ด) และเป็นคำตอบของข้อที่ผู้เรียนผลิตเองอย่างน้อย 1 ข้อ (fill_blank, เฉลยของ translate_th_en หรือ arrange_words, dictation)

### กฎเพิ่มจากสัปดาห์ 13 (can / could)
- `modal-base` (error): หลัง can / can't / cannot / could (และหลังประธานของคำถาม "Can she ...") ห้ามเป็น to, รูป -s, -ing, -ed หรือรูปอดีตไม่ปกติ ("can to swim", "she can swims", "can't went") ตรวจข้อความอังกฤษทุกที่รวมคำตอบ `accept`
- ประตู `can` / `could` ตรวจเมื่อใช้ก่อนวัน 85 / 86; คำตอบสำรองใน `accept` ยังได้รับการยกเว้นเหมือนเดิม (วัน 5 มี "Can you spell your name" เป็นคำตอบสำรอง)

### กฎเพิ่มจากสัปดาห์ 14 (เปรียบเทียบ)
- `wrong-comparative` (error): ตารางจาก bank (คำคุณศัพท์แต่ละคำลง `forms.comparative`) บอกว่าคำไหนใช้ -er คำไหนใช้ more: ห้าม "more big", "more bigger", "more better", "more good", "gooder", "badder", "worser", "expensiver", "beautifuller" และห้ามเขียน than เป็น "that" / "then" หลังรูปเปรียบเทียบ (ภายในประโยคเดียว) ตรวจข้อความอังกฤษทุกที่รวมคำตอบ `accept`
- ประตู `comparative` (รูป -er ที่ลงรายการและ than; "more than one" เป็นจำนวน ไม่ถูกตรวจ), `comparative-more` (more + คำคุณศัพท์ของ bank ที่ comparative ขึ้นต้นด้วย more, better than และรูปไม่ปกติเช่น worse), `superlative` (รูป -est, most + คำคุณศัพท์ ยังไม่สอน)

### กฎเพิ่มจากสัปดาห์ 15 (going to, want to)
- ประตู `going-to` / `going-to-question` / `infinitive-want`: ตรวจที่ระดับประโยค "going to" + กริยาเดิมของ bank (ไม่ใช่สถานที่; กริยาที่เป็นนามด้วยอย่าง work ถูกยกเว้น เพราะ "going to work" = ไปที่ทำงาน; rain และ snow ถูกเพิ่มเป็นกริยาพิเศษ) คำถามและปฏิเสธเป็นประตูของวัน 100; want / need / like / hope / hate / love (ทุกรูปผัน) + to + กริยาเดิมเป็นประตูของวัน 101
- `infinitive-form` (error): หลัง going to และ want / need / like / hope / hate / love + to ต้องเป็นกริยาเดิม (ห้าม "going to went", "going to goes", "wants to goes", "want to going", "going to to") และ going to ต้องมี am / is / are นำหน้า ("I going to swim" ผิด; "Leo's going to" ถูก; ช่องว่าง `___` ของ fill_blank ไม่ถูกตรวจ)

### กฎเพิ่มจากรีวิวสัปดาห์ 15 (PR #75)
- `infinitive-form` ตรวจ "I not going to swim" และประธานที่เป็น my / the + คำนาม ("My mother going to pack") ที่ไม่มี be
- `want-bare-verb` (error): want / need / like / hope / hate / love + กริยาเดิมที่ไม่มี to ("I want go", "She needs buy"); กริยาที่เป็นคำนามได้ด้วย (help, rest, swim, ...) อยู่ในรายการยกเว้น `NOUN_CAPABLE`
- `weak-form-ipa`: "tə" ที่ตามด้วยคำที่ขึ้นต้นด้วยสระใน IPA เป็น error (to ก่อนสระคือ /tu/)
- `cast-fixed-facts`: ตาราง `FIXED_DREAMS` (ลีโออยากเป็นนักบิน ลูกพี่ลูกน้องอยากเป็นพยาบาล) และอ่านตัวอย่างของคำศัพท์ด้วย (ตัวอย่างของทุกคำที่สอนแล้ว)

### กฎเพิ่มจากสัปดาห์ 16 (ที่สุด, will)
- `wrong-superlative` (error): ตารางจาก bank (`forms.superlative`): คำสั้นไม่ใช้ most ("most big", "most biggest", "most best", "most good"), คำยาวไม่ใช้ -est ("expensivest", "beautifulest"), รูปที่แต่งเอง (goodest, baddest, worstest, "most bad") คำที่ใช้ได้ทั้งสองแบบอยู่ใน `TWO_FORM_ADJECTIVES` ("most people", "most of the", "at most" ยังถูกต้อง เพราะตรวจเฉพาะ most + คำคุณศัพท์ของ bank)
- `missing-the-superlative` (warning): รูปที่สุดต้องมี the หรือ possessive นำหน้า ("He is the tallest boy", "my best friend", "Leo's best friend") เป็น warning ไม่ใช่ error เพราะ "I like it best" และ "Who is tallest?" เป็นอังกฤษที่ถูก (ข้ามเมื่อรูปที่สุดอยู่ท้ายประโยค)
- `modal-base` ตรวจ will / won't / 'll ด้วย และตรวจ modal สองตัวติดกัน ("won't can", "will can")
- `grammar-note-length`: นับตัวอักษร **ดิบ** (รวมสระและวรรณยุกต์) เกิน 400 เป็น error (ผู้ตรวจนับแบบดิบ)

### `grammar-note-required` (warning ตอนนี้): วันแรกที่ใช้รูปไวยากรณ์ต้องมีการ์ด
ในบทแรกที่ **ใช้** โครงสร้างที่มีประตูใน `grammar-not-yet` (ข้อความอังกฤษที่ผู้เรียนเห็น ไม่นับข้อความในการ์ดเอง) บทนั้นต้องมี `grammar_note` ที่ `structures` มีโครงสร้างนั้น เป็น **warning** เพราะวัน 29–35 ยังไม่มีการ์ด (ไม่ขวางของเดิม) จะเปลี่ยนเป็น error ได้ด้วยการแก้ค่าเดียว `GRAMMAR_NOTE_REQUIRED_SEVERITY` ใน `src/lib/content/rules/grammar-note.ts` บทหลังจากนั้นที่ใช้ซ้ำไม่ต้องมีการ์ด

```
WARN content/lessons/day-036.json [d036-pron-03]: the grammar structure "third-person-s" (the Present Simple -s of he / she / it (likes, lives, works)) is used for the first time on day 36 ("eats" in d036-pron-03 text) but the lesson has no grammar_note that explains it. Add a grammar_note as the first exercise of a section (not pronunciation) with "structures": ["third-person-s"], a Thai explanation (titleTh, bodyTh) and 1-6 examples.
```

### ภาระของบทเรียน: คำใหม่ต่อวัน การเจอคำซ้ำ และการ์ดจับคู่ (ตัดสินใจโดยเจ้าของ 2026-11-28)
สัปดาห์ที่ 6 เป็นสัปดาห์แรกที่สอน 10–12 คำต่อวัน จึงมีกฎต่อไปนี้ (ไฟล์ `word-load.ts`; แต่ละกฎมีค่าคงที่ "เริ่มใช้ตั้งแต่วัน/สัปดาห์ไหน" เพื่อไม่ขวางสัปดาห์ 1–5)
- **`new-words-per-day` (error):** บทไม่มี `vocab` เกิน 12 คำทุกวัน (ตรวจใน `validate.ts`) และตั้งแต่ **วัน 43** บทที่มี `grammar_note` (วันที่เริ่มรูปไวยากรณ์ใหม่) สอนได้ไม่เกิน **9 คำ** (`GRAMMAR_DAY_MAX_NEW_WORDS`) วันอื่นสอนได้ถึง 12
- **`word-exposure` (warning ตั้งแต่วัน 36):** คำใหม่ของบทต้องปรากฏอย่างน้อย **3 ครั้ง** ใน **2 ชนิด exercise** ขึ้นไปของบทเดียวกัน (ไม่นับ `vocab_match`; นับรูปผัน; นับเฉพาะสิ่งที่ผู้เรียน **ได้ยิน อ่านเป็นบทความ/บทสนทนา พูด หรือเขียนเอง** ไม่นับข้อความคำถามที่มีคำแปลไทยกำกับ ตัวเลือกคำตอบ คำฝึกเสียง (`phoneme_intro`, `minimal_pair`) และตัวอย่างในการ์ดไวยากรณ์ ซึ่งผู้เรียนแค่ผ่านตา) ข้อความบอกจำนวนแยกตามชนิดและบอกให้เพิ่มในข้อฟัง/พูด/อ่าน/เขียน
- **`week-recycle` (warning ตั้งแต่สัปดาห์ 6):** ทุกคำที่สอนในวัน `lesson` ของสัปดาห์ต้องปรากฏอย่างน้อย 1 ครั้งในวัน `review` หรือ `challenge` ของสัปดาห์เดียวกัน (ไม่นับ `vocab_match`) รายงานรายคำพร้อมวันที่สอน
- **`vocab-match-covers-new-words` (error ตั้งแต่วัน 36):** `vocab_match` ของวันรวมกันต้องมีทุกคำใหม่ของวัน และ `vocab_match` หนึ่งข้อมีได้ไม่เกิน **8 คู่** (12 คู่ไม่พอดีหน้าจอ 360px) ให้แยกเป็นสองข้อ

```
WARN content/vocab/oxford-3000/a1.json [v-salt]: "salt" is a new word of day 37 but appears 1 time in 1 exercise type outside vocab_match (repeat_after_me: 1). A new word needs at least 3 occurrences in at least 2 different exercise types of its own lesson: use it in one more listening, speaking, reading or writing exercise.
ERROR content/lessons/day-040.json [d040-vocab-01]: this vocab_match has 9 pairs but at most 8 fit a 360px phone screen. Split it into two vocab_match exercises of at most 8 pairs.
```

### `phrase-lint` (warning): สำนวนที่ไม่ควรสอน
ตาราง `PHRASE_LINTS` ใน `phrase-lint.ts` (เพิ่มเมื่อรีวิวเจอซ้ำครั้งที่สอง): `like some` (ยกเว้นประโยคที่มี `would`/`'d`, `some of`, หรือ `some ... but`), `I order ... please` (เฉพาะเมื่อ `please` ปิดอนุประโยค; ยกเว้น `Can I order`; `please note` ไม่ถูกเตือน), `do you not`, `How many X has the/a/my/...` (ยกเว้นเมื่อมี past participle ตามหลัง: `How many cats has the dog eaten?`) ตรวจทั้งบทเรียนและ checkpoint ข้อความบอกรูปที่ใช้แทน

### `vocab-used`: คำใหม่ต้องถูกใช้ในวันนั้น
ทุก id ใน `vocab` ของบทต้องปรากฏ (รวมรูปผัน) ในข้อความอังกฤษที่ผู้เรียนเห็นของ exercise อย่างน้อยหนึ่งข้อในบทเดียวกัน (นับรวมคำฝึกเสียง แต่ไม่นับ `vocab_match` ที่แสดงแค่คู่คำ) คำหลายคำเช่น `wake up` ถือว่าใช้เมื่อคำหลัก (`wake` และรูปผัน `wakes`/`waking`/`woke`) ปรากฏ ส่วนคำเสริมเดี่ยว ๆ (`up`) ไม่นับ

```
ERROR content/lessons/day-005.json [v-letter]: vocab[1]: "letter" is taught on day 5 but no exercise of this lesson uses it (looked for "letter" or an inflected form in the learner-facing English). Use it in an exercise or move it to the day that does.
```

### `gloss-unique`: คำแปลบนแฟลชการ์ดต้องไม่ซ้ำ
การ์ดไทย→อังกฤษแสดง `th` ทั้งสตริง จึงเทียบ *สิ่งที่ผู้เรียนเห็น*: รายการคำแปล (แยกด้วยจุลภาคนอกวงเล็บ รวมข้อความในวงเล็บ ปรับเป็น NFC ยุบช่องว่าง ตัดอักขระความกว้างศูนย์) ถ้าสองคำที่สอนแล้วมีรายการเหมือนกันเป๊ะ การ์ดแยกไม่ได้ **error** ไม่มีทางหนี: แก้คำแปลให้ต่างกัน (เช่น เติมวงเล็บอธิบาย) ส่วนรายการที่เหมือนกันเฉพาะเมื่อไม่นับวงเล็บ (`ไม่ (คำตอบ)` กับ `ไม่ (วางหลัง is)`) เป็นการ์ดคนละใบ จึงผ่าน แต่พิมพ์ **WARN** (`near-clash`) ให้ผู้ตรวจดู ไม่ทำให้ตรวจไม่ผ่าน

```
ERROR content/vocab/oxford-3000/a1.json [v-nice]: th "ดี, น่ายินดี": the gloss item "ดี" is also a gloss item of v-good ("ดี"); the Thai->English flashcards cannot tell them apart. Rewrite one gloss to disambiguate it (e.g. add a qualifier in parentheses or a distinguishing word).
WARN content/vocab/oxford-3000/a1.json [v-not]: near-clash: the gloss item "ไม่ (วางหลัง is)" matches "ไม่" in v-no ("ไม่ (คำตอบ)") once the parenthetical qualifiers are removed. ...
```

### `gloss-no-headword`: คำแปลต้องไม่มีตัวคำตอบ
การ์ดไทย→อังกฤษ, `spell_word` และ `vocab_match` แสดง `th` ของคำแล้วให้ผู้เรียนนึกคำอังกฤษ ถ้า `th` มีหัวคำ (`word`) หรือรูปใน `forms` ของคำนั้นเอง การ์ดก็พิมพ์คำตอบให้เห็น **error** ทั้งคลัง (สอนแล้วหรือยัง) ไม่มีทางหนี: ตรวจทั้งคำ ไม่สนตัวพิมพ์เล็กใหญ่ ค่าใน `forms` ที่คั่นด้วย `/` (`am / is / are`) นับทีละรูป รูปสองคำ (`more fluent`, `gave up`) นับเมื่อปรากฏทั้งวลี และไม่นับเครื่องหมาย `pattern` / `gradable` ตัวอย่างวลีที่มีหัวคำอยู่ข้างใน (`at home = ที่บ้าน`) ก็ผิด เพราะบอกคำตอบเหมือนกัน คำอังกฤษ**คำอื่น**ใส่เป็นคำใบ้ได้ (`กว่า (ใช้หลังคำเปรียบเทียบ เช่น bigger ...)`) วิธีแก้: เขียน `...` แทนหัวคำ (`ที่บ้าน = at ...`) หรืออธิบายรูปแบบเป็นไทย (`แม้จะ ... (ตามด้วยคำนาม หรือ -ing)`)

```
ERROR content/vocab/oxford-3000/b1.json [v-despite]: th "แม้จะ ... (despite + คำนาม / -ing)" contains "despite", the answer of its own card: ...
```

### `pronunciation`: ความสอดคล้องของข้อฝึกออกเสียง
- `repeat_after_me` ที่มี `ipa`: จำนวนคำใน `ipa` ต้องเท่ากับจำนวนคำใน `text` (กัน IPA ของประโยคอื่น)
- `minimal_pair`: ห้ามใช้คำที่ออกเสียงได้หลายแบบตามความหมาย (`HETERONYMS` ใน `pronunciation.ts`: live, read, lead, wind, tear, close, bow, row, use, present, record, object, minute ...) เพราะ TTS อ่านไม่แน่นอน
- ถ้า `instruction` ของ `repeat_after_me`/`phoneme_intro` เอ่ยสัญลักษณ์ IPA ระหว่างเครื่องหมาย `/ /` (เช่น `/ɔː/` จะติดกับตัวอักษรไทยก็ได้) สัญลักษณ์นั้นต้องอยู่ใน `ipa` **ในฐานะหน่วยเสียงเต็ม** (`/ɪ/` ไม่ตรงกับ `aɪ`, `/e/` ไม่ตรงกับ `eɪ`, `/t/` ไม่ตรงกับ `tʃ`) ของข้อนั้น (หรือของคำตัวอย่างใน `examples` ที่มีในคลัง) `tipTh` ของ `phoneme_intro` เอ่ยเสียงอื่นเพื่อเทียบได้ จึงไม่ถูกตรวจ ข้อ `repeat_after_me` ที่เอ่ยสัญลักษณ์แต่ไม่มี `ipa` ก็ผิด

```
ERROR content/lessons/day-010.json [d010-pron-03]: ipa "/ɪˈlevn twelv/" has 2 word(s) but text "Eleven, twelve, thirteen, fourteen, fifteen." has 5 word(s); the IPA probably belongs to another sentence.
ERROR content/lessons/day-010.json [d010-speak-03]: the instruction names /ɔː/ but the item's ipa "/ˌsɪksˈtiːn .../" does not contain it. Practise the sound ...
```

### `sound-words`: เสียงที่เอ่ยถึงต้องอยู่ในคำที่ยกมา
เมื่อ `instruction.th`, `instruction.en` หรือ `tipTh` ของ exercise ใดเขียนว่า `/x/ ใน w1, w2 และ w3` (หรือ `/x/ in w1, w2 and w3`) ทุกคำในรายการที่มี entry ในคลังคำต้องมี `/x/` (เป็นหน่วยเสียงเต็ม เหมือนกฎ `pronunciation`) ใน IPA แบบ US หรือ UK อย่างใดอย่างหนึ่ง ถ้าไม่มี เป็น **error** (เหตุการณ์จริง: "ระวังเสียง /v/ ใน five, seven, sixteen และ seventeen" ทั้งที่ sixteen ไม่มี /v/) ถ้าคำไม่มี entry ในคลัง ตรวจไม่ได้ จึงเป็น **warning** บอกให้ผู้เขียนตรวจ IPA เอง (หรือเพิ่มคำนั้นเข้าคลัง)
- รายการคำหยุดเมื่อเจอคำที่ไม่ใช่ตัวอักษรละติน: `/w/ ใน we กับ /v/ ใน live และ very` อ่านเป็นสองข้อความ (`we` | `live, very`) และ `/v/ ใน eleven, twelve และ /θ/ ใน thirteen` ก็เช่นกัน
- รายการภาษาอังกฤษหยุดที่ `not` / `unlike` / `but` (`/θ/ in three, not in this` อ่านเป็น three) เทียบ IPA โดยรวมตัวสะกดที่พิมพ์ต่างกัน (`g`=`ɡ`, `ʧ`=`tʃ`, `ʤ`=`dʒ`, `ɹ`=`r`) และ `/ɑ/ /ɔ/ /ɜ/` ที่ไม่มี `ː` ตรงกับสระยาวของคลัง (`/i/` ไม่ตรงกับ `iː`)
- **ต้องมีทั้ง US และ UK:** เสียงที่ระบุต้องอยู่ใน IPA ของคำทั้งแบบ US และ UK ถ้าอยู่แค่แบบเดียว (เช่น `sandwich` /tʃ/ ใน US แต่ UK เป็น /dʒ/) เป็น **warning** บอกสำเนียงที่ไม่มี ถ้าไม่มีทั้งสองแบบยังเป็น **error**
- ไม่นับเป็นข้อความอ้าง (ข้าม): เสียงที่เขียนหลัง `ไม่ใช่`/`ต่างจาก`/`not` (เป็นเสียงที่คำ *ไม่มี* เพื่อเทียบ) และรายการที่ขึ้นต้นด้วย `the/a/an/word`
- คำที่เป็นรูปผันของ entry (เช่น `women` ของ `woman`) ถือว่าไม่มี entry เพราะ IPA ของรูปผันต่างจากคำฐาน: ถ้าอยากให้ตรวจได้ ให้เพิ่มเป็น entry เอง
- ไม่ตรวจ: ชื่อเสียงที่เขียนแบบอื่น (เช่น "เสียง v" ไม่มี `/ /`), ชื่อบท/objectives, คำที่ยกมาโดยไม่มีคำว่า ใน/in ติดหลังเสียง

```
ERROR content/lessons/day-017.json [d017-speak-03]: the text names /v/ in a list of words, but the vocab bank's IPA says "sixteen" (ipa /ˌsɪksˈtiːn/) does not contain /v/. Remove that word from the list, or name the sound the word really has.
WARN content/lessons/day-021.json [d021-pron-02]: the text names /ð/ in a list of words, but "them" has no vocab entry, so the sound could not be checked. Check the IPA yourself, or add the word to the vocab bank.
```

### `phoneme-tags`: section ที่สอนหลายเสียงต้องติดแท็กเสียงให้ทุกข้อ
ใน section `pronunciation` ที่มี `phoneme_intro` ถ้า section นั้นสอนเสียงมากกว่าหนึ่งเสียง ทุก `minimal_pair` และ `repeat_after_me` ใน section ต้องมี `phonemes` (array ของรหัสเสียง ชุดเดียวกับ `phoneme_intro.phoneme` เช่น `["th", "dh"]`) ไม่เช่นนั้นข้อนั้นจะได้แท็กตั้งต้นเป็นรหัสของ `phoneme_intro` ตัวแรกเท่านั้น (ดู `src/lib/attempts/derive.ts`) และการพลาดเสียง /ð/ จะถูกนับเป็นพลาดเสียง /θ/ เป็น **error** เพราะวิธีแก้คือเติม array อย่างเดียว

"สอนหลายเสียง" ตัวตรวจรู้ได้จาก 3 อย่างเท่านั้น: `ipa` ของ `phoneme_intro` เอ่ยสัญลักษณ์ 2 ตัวขึ้นไป (`"/θ/ /ð/"`), section มี `phoneme_intro` มากกว่า 1 ข้อ, หรือมีข้อใดใน section ที่ติด `phonemes` ไว้ 2 รหัสขึ้นไปแล้ว (คู่เทียบ เช่น `["v", "w"]`) **ตรวจไม่ได้:** section ที่ intro เอ่ยเสียงเดียว และคู่เสียงเทียบที่ไม่มีข้อไหนติดแท็ก 2 รหัสเลย ผู้เขียนต้องคิดเอง (ถ้า `minimal_pair` เทียบสองเสียง ให้ติด `phonemes` ทั้งสองเสียงเสมอ) ข้อใน section อื่น (เช่น `speaking`) ไม่ถูกตรวจ

```
ERROR content/lessons/day-018.json [d018-pron-02]: this pronunciation section teaches more than one sound (/θ/ and /ð/), but this minimal_pair has no "phonemes", so it would be tagged only "th" (the first phoneme_intro's code) and a miss on the other sound is counted against the wrong one. Add "phonemes": [...] with the code(s) of the sound(s) it practises, the same codes as phoneme_intro.phoneme.
```

**เสียงของแท็กต้องอยู่ในข้อนั้น (error):** ข้อ `minimal_pair` / `repeat_after_me` ที่ติด `phonemes` ต้องมีอย่างน้อยหนึ่งเสียงของรหัสที่ติด (เสียงของรหัสมาจาก `ipa` ของ `phoneme_intro` ที่ประกาศรหัสนั้น เช่น `y` → `/j/`) ใน IPA ของข้อ (`ipa` ของข้อเอง หรือ IPA ของคำในคลัง ตัดสินเมื่อรู้ IPA ครบทุกคำเท่านั้น) รหัสที่ไม่มี `phoneme_intro` ประกาศ ข้ามไป (เหตุการณ์จริง: ข้อที่ติด `y` แต่ข้อความไม่มี /j/)

### `cast-consistency` (warning): ตัวละครเดียวกันอายุเท่าเดิมตลอดสัปดาห์
ภายในสัปดาห์เดียวกัน (วัน 7k+1 ถึง 7k+7) ชื่อเดียวกัน (ต้องอยู่ใน `PROPER_NAMES`) ต้องมีอายุเดียวกัน ถ้าพบสองอายุ ตัวตรวจ **เตือน (warning)** หนึ่งข้อต่อชื่อ ระบุทั้งสองตำแหน่งและอายุ (warning ไม่ทำให้ check ล้ม แต่ขึ้นใน job summary ของ CI) ใช้ warning เพราะคนสองคนอาจใช้ชื่อเดียวกันได้ ถ้าเป็นคนละคนให้เปลี่ยนชื่อคนใดคนหนึ่ง ตัวตรวจอ่านรูปเหล่านี้ในข้อความอังกฤษที่ผู้เรียนเห็นและ `examples` ของคำ (นับที่วันที่สอนคำนั้น):
- `Ann is thirteen` / `Ann's 13` / `Ben is 14 years old` (ชื่อ + is/'s + เลข 1–120 ที่ตามด้วยจบประโยค, `years old`, and หรือ but)
- บทสนทนา `Ann: No, I am not. I am thirty.` ป้ายชื่อหน้าบรรทัดเป็นผู้พูดของ `I am N` ในบรรทัดนั้น และถูกตัดออกก่อนอ่านรูปอื่น
- `I am Ann ... I am nineteen` / `My name is Sam. I'm 12` เฉพาะเมื่อข้อความนั้นมีชื่อผู้พูดเพียงชื่อเดียว
- `This is my friend, Ann. She is eight.` (`He/She is N` ที่ตามหลังประโยคที่มีชื่อเพียงชื่อเดียว)

**ตรวจไม่ได้** (ผู้เขียนต้องระวังเอง): อายุที่เขียนแบบอื่น (`Ann has ... birthday`, ปีเกิด), `How old is Ann?` + คำตอบที่อยู่คนละประโยค, `They are ten`, ข้อความที่มีผู้พูดสองคน (`Ann: I am ten` / `Ben: I am nine` ในบทสนทนา), ชื่อที่ไม่อยู่ใน `PROPER_NAMES`, และข้ามสัปดาห์ (สัปดาห์ใหม่เปลี่ยนตัวละครได้)

```
WARN content/lessons/day-010.json [d010-listen-02]: "Ann" has two different ages in days 8-14: 10 in content/lessons/day-009.json [d009-write-02] text ("Ann is ten") but 15 in content/lessons/day-010.json [d010-listen-02] audioText ("Ann is fifteen"). Within one week a character keeps one age: change one of them (or use another name if these are two different people).
```

### `arrange-words`: ชื่อเฉพาะต้องตรงกับที่ UI แสดง
UI (`tile-label.ts`) แสดงแผ่นป้ายเป็นตัวพิมพ์เล็กทั้งหมด ยกเว้น `I` และคำที่ขึ้นต้นตัวใหญ่ *กลางประโยค* ใน `answer` หรือ `accept` กฎจึงบังคับว่า
- คำขึ้นต้นตัวใหญ่กลางประโยค (ไม่ใช่ `I`) ต้องอยู่ใน `PROPER_NAMES` (`allowlists.ts`)
- ชื่อใน `PROPER_NAMES` ที่ขึ้นต้นประโยคอย่างเดียวในทุกประโยคที่รับ จะถูกแสดงเป็นตัวเล็ก (`sam`) ให้เพิ่ม `accept` ที่ชื่ออยู่กลางประโยค (เช่น `"My friend is Sam"`) หรือเรียบเรียงใหม่

```
ERROR content/lessons/day-001.json [d001-write-01]: "Sam" is a proper name that only starts a sentence here, so the tile UI shows it in lower case ("sam"). Add an accepted sentence with "Sam" in the middle ...
```



### `arrange-question`: ประโยคบอกเล่าที่สลับเป็นคำถามได้ต้องรับคำถามด้วย
`arrange_words` ที่ `answer` เป็น `<Subject> is/are/am ...` (หรือ `<Subject> can/could/should/must/will/would ...`) ใช้แผ่นป้ายชุดเดียวกันต่อเป็นคำถาม Yes/No ได้ (`Is <subject> ...`) ผู้เรียนต่อแบบไหนก็ได้ จึงต้องมีประโยคคำถามนั้นใน `accept` (เทียบแบบเดียวกับตอนตรวจคำตอบ: ไม่สนตัวพิมพ์ใหญ่เล็กและเครื่องหมายวรรคตอน) ถ้าข้อนั้นตั้งใจรับเฉพาะประโยคบอกเล่า ให้ตั้ง `"statementOnly": true` เป็น **error** เพราะประโยคคำถามที่กฎสร้างให้เป็นภาษาอังกฤษที่ถูกเสมอ และมีทางหนีด้วย `statementOnly`

ตัวตรวจสร้างประโยคคำถามเฉพาะเมื่อทุกอย่างก่อนกริยาเป็นประธานที่รู้จักแน่ๆ: สรรพนาม, determiner/possessive (`my`, `Tom's`), เลข, adjective/คำนามในคลัง, ชื่อใน `PROPER_NAMES` (หรือ `Mr/Mrs/Ms/Miss/Dr` + ชื่อ), เชื่อมด้วย `and`, และวลีบอกที่ในประธาน (`The cat in the box is big`) คำอื่นก่อนประธาน (`Tomorrow we will ...`, `Maybe she is ...`, `Usually I am ...`, `Of course he is ...`) หรือคำที่คลังไม่รู้จัก ทำให้ไม่สร้างคำถามเลย (ประโยคกลับด้านจะไม่ใช่ภาษาอังกฤษ)

กฎ **ข้าม** (ตั้งใจให้แคบและแม่น): ประโยคปฏิเสธ (`I am not ...`), wh-question (`How are you`), `Yes, ...`/`No, ...`, ประโยคที่มีเครื่องหมายจุลภาค, สองอนุประโยค (มี is/are/modal ตัวที่สอง หรือ and/but/or/because/so/if/when หลังกริยา), `Here is ...`, คำสั่ง/คำเปิด (`Please be ...`), คำย่อ (`She's ...`) และกรณีที่แผ่นป้ายต่อประโยคคำถามนั้นไม่ได้

```
ERROR content/lessons/day-017.json [d017-write-01]: "My baby is very happy" has the same tiles as the yes/no question "Is my baby very happy", so a learner can build the question, but it is not in accept and would be marked wrong. Add "Is my baby very happy" to accept, or set "statementOnly": true if only the statement may be accepted.
```

### `answer-forms`: รูปคำตอบที่ตัวตรวจไม่พับให้
ตรวจ `accept`/`audioText`/`answer` ของ `dictation`, `translate_th_en`, `fill_blank` (ข้ามข้อที่ตั้ง `strict: true`) ตามตารางข้อ 7 ของหัวข้อการเทียบคำตอบ: ถ้ามีรูปที่ไม่พับ ต้องใส่รูปคู่กันใน `accept` ด้วย หรือตั้ง `strict: true` และ `fill_blank` ที่เฉลยเป็นคำย่อ/คำเต็ม/ตัวเลข ต้องตั้ง `strict` ให้ชัด
- `'s` ก่อน participle หรือคำ `-ed`, `X has + participle`, `X is + participle` (X = he/she/it/that/there/here/what/where/who/how/name หรือชื่อ), `pronoun would` (ไม่ใช่ก่อน like/love), `Name is`, `'d`: ต้องมีทั้งสองรูป ข้อความของตัวตรวจ **ไม่ยกประโยคตัวอย่างที่อาจผิดไวยากรณ์** ให้เลือกรูปเต็มที่ถูกเอง: `X has ...` (perfect) หรือ `X is ...` (adjective/passive)
- possessive: `Name's` ตามด้วยคำนามจากคลังคำ (หรือ adjective + คำนาม) ถือเป็นความเป็นเจ้าของ ไม่ผิด (`It is Ann's pen`); ตามด้วย a/the/from/in/not/adjective ล้วน ถือเป็นคำย่อ ต้องใส่ `Name is ...`; พหูพจน์ `students'` ผ่าน
- ลำดับที่ 1st–100th และ `twenty first` = `twenty-first`

```
ERROR content/lessons/day-020.json [d020-write-03]: "He's tired": "he's" before "tired" is ambiguous ("he is" or "he has"), so grading does not fold it. Also accept whichever full form is correct: "X has ..." (perfect) or "X is ..." (adjective or passive), or set "strict": true on this exercise (then only the listed spellings are accepted).
ERROR content/lessons/day-021.json [d021-write-02]: answer "ten" is a contraction, a full form or a number; grading would fold it with its other spelling. Decide explicitly: set "strict": true (only "ten") or "strict": false (the other spelling is accepted too).
```

### `answer-forms`: ข้อสังเกตเพิ่ม
- `'s` พับเฉพาะในบริบทที่แน่ใจว่าไม่ใช่กริยา (allow-list) คำที่ไม่รู้จักจึงทำให้เข้มขึ้นเท่านั้น ไม่เคยทำให้รับคำตอบผิด; กฎและการตรวจคำตอบใช้ฟังก์ชัน `sReading` ตัวเดียวกัน
- คำนามทั่วไป + `'s` + a/an/the/not/คำบุพบท (`My mother's a teacher`) ต้องใส่ `My mother is ...` ด้วย
- `Name's` + คำที่เป็นทั้งคำนามและ adjective/adverb (`Tom's home`, `Ann's back`) ถือเป็นคำย่อ; adjective สูงสุด 2 คำ + คำนาม (`Ann's big red bag`) ถือเป็น possessive

- เขียนความเป็นเจ้าของด้วย `has` / `has got` ห้ามเขียนเป็น `'s` (`He's two cars` ผิด): ตัวตรวจเตือน (warning) เมื่อ `he's`/`she's` ตามด้วย no/many/a lot of/เลข 2-10 + คำนามในคลังคำ ที่ไม่ใช่หน่วยเวลา
- ท้ายประโยคย่อย (`Yes, he is.`) และสรรพนามเดี่ยวหลัง `is` (`Where is he?`) ไม่ต้องมีรูปย่อ

### `thai-names`: ชื่อตัวละครเขียนเป็นภาษาไทยแบบเดียวทุกบท
`THAI_NAMES` ใน `src/lib/content/rules/allowlists.ts` เก็บการสะกดภาษาไทยของ **ทุกคน** ใน `PROPER_NAMES` (สถานที่ไม่ต้องมี) **ชื่อใหม่ต้องเพิ่มที่นี่ในวันที่เริ่มใช้** (เช่น `Mali: "มาลี"`) แล้วเขียนแบบเดียวกันทุกบท
- ชื่อที่อยู่ในข้อความอังกฤษของบท แต่ยังไม่มีใน `THAI_NAMES` เป็น **warning**: `add the Thai spelling of "Kate" to THAI_NAMES in src/lib/content/rules/allowlists.ts ...`
- ในข้อความไทยของบทนั้น (ทุกช่อง ยกเว้น `tipTh` ที่อธิบายเสียง) คำที่ต่างจากการสะกดที่ลงทะเบียนไว้ **1 ตัวอักษร** (2 ตัวสำหรับการสะกดที่ยาว 5 ตัวอักษรขึ้นไป; สระบนและวรรณยุกต์ไม่นับเป็นตัวอักษร) เช่น `ลีโอว` แทน `ลีโอ`, `นัน` แทน `แนน`, `เคธ` แทน `เคท` เป็น **warning** (ไม่ใช่ error): ชื่อ 3–4 ตัวอักษรอยู่ห่างคำสามัญได้ทั้งนั้น (`แดง`~`แดน`, `เจ็ด`~`เจน`, `จริง`~`จิม`) ตัวตรวจจึงบอกได้แค่ว่า "อาจสะกดผิด"
- **คำที่รู้จักไม่ถูกรายงาน:** คำใน `COMMON_THAI_WORDS` (`allowlists.ts`, มือเขียน) และส่วนหนึ่งของคำแปลไทย (`th`) ของคลังคำทั้งหมด (สร้างตอนรัน; ไม่รวมประโยคตัวอย่างเพราะมีชื่ออยู่ในนั้น) ถ้าตัวตรวจเตือนคำสามัญ ให้เพิ่มคำนั้นใน `COMMON_THAI_WORDS` (ห้ามเพิ่มเพื่อซ่อนชื่อที่สะกดผิด) เทสต์ `thai-names.precision.test.ts` ต้องไม่พบการรายงานในประโยคสั่งงาน/คำถามระดับ A1 กว่า 60 ประโยคเมื่อทุกชื่ออยู่ในบท
- ภาษาไทยไม่มีช่องว่าง ตัวตรวจจึงตั้งใจให้แคบ: คำที่เข้าข่ายต้องอยู่ระหว่าง (ต้นข้อความ หรือ `ของ/กับ/และ/คือ/ว่า/ถาม/ชื่อ...`) กับ (ท้ายข้อความ หรือ `อายุ/อยู่/เป็น/สี/ราคา/เท่า...`), มีตัวอักษรเหมือนกันตามลำดับอย่างน้อยความยาว−1 และไม่ใช่การสะกดของชื่ออื่น (`แอน` ห่างจาก `แนน` 1 ตัว)
- ชื่อที่การสะกดไทยเป็นคำสามัญอยู่แล้ว (`Mai`=ไหม, `Nok`=นก, `Lek`=เล็ก, `Fon`=ฝน; รายการ `THAI_NAME_IS_A_WORD`) ไม่ถูกตรวจการสะกดผิด
- **ตรวจไม่ได้:** การสะกดผิดที่อยู่ติดคำที่ไม่อยู่ในรายการ `BEFORE`/`AFTER` ใน `thai-names.ts`, ชื่อที่สะกดถูกแต่สลับคน, ชื่อไทยในบทที่ไม่มีชื่ออังกฤษคู่กัน

```
WARN content/lessons/day-027.json [d027-listen-01]: "ลูกบอลของลีโอวอยู่ที่ไหน" writes "ลีโอว", which may be a misspelling of the name "Leo" (its Thai spelling is "ลีโอ", THAI_NAMES in src/lib/content/rules/allowlists.ts). Write "ลีโอ" everywhere; if "ลีโอว" is an ordinary word, add it to COMMON_THAI_WORDS (same file) so it is not reported again.
```

### `grammar-note-length` (warning): การ์ดต้องสั้นพอสำหรับมือถือ
เตือนเมื่อ (1) `bodyTh` ยาวเกิน **400** ตัวอักษร (เป้าหมายใน template ~350) นับสิ่งที่ผู้เรียนเห็น: ทุกตัวอักษร ช่องว่าง ตัวละติน และสัญลักษณ์ (`✗ → ✓`) นับตัวละ 1 แต่ **สระบน/ล่างและวรรณยุกต์ภาษาไทยไม่นับ** (`กิน` = 2, `ก่` = 1) (2) `table` มีเกิน **6 แถว นับรวมหัวตาราง** (หัวตารางวาดเป็นแถวหนึ่ง) (3) ส่วน `ผิดบ่อย` มี ✗ ที่ไม่มี ✓ ตามหลังเลย (เหตุการณ์จริง: สองการ์ดลงแต่รูปผิดไม่มีรูปถูก) เขียน `ผิด ✗ → ถูก ✓` เสมอ (แบบย่อ `A ✗ / B ✗ → A2 ✓ / B2 ✓` ใช้ได้)

### `fronted-variant` (warning): ประโยคที่ขึ้นต้นด้วยคำบอกเวลา/ความถี่ต้องรับด้วย
`arrange_words` และ `translate_th_en` ที่คำตอบมีส่วนที่ย้ายไปต้นประโยคได้ ต้องมีประโยคที่ย้ายแล้วใน `accept` ด้วย: `sometimes` / `usually` (ไม่ได้อยู่ต้นประโยค) และวลีเวลา/สถานที่ **ท้ายประโยค**: `every day|week|morning...`, `at the weekend`, `at weekends`, `at night`, `in the morning|afternoon|evening`, `on Monday(s)`, `after|before X` (เหตุการณ์จริง: 6 ข้อสัปดาห์ 7 ไม่รับ `Sometimes we watch a film` / `Every day I walk to school` ทั้งที่การ์ดสอนไว้เอง) ข้อความบอกประโยคที่ต้องเพิ่ม **ไม่เตือน:** `always`/`never`/`often` (ย้ายแล้วไม่เป็นธรรมชาติ), คำถาม, คำสั่ง, ประโยคที่มี `,` / and / but / or คั่นหน้า adverb, `look/take/ask after`, วลี after/before ที่มี is/are, before / after + สรรพนามล้วน ("before this one", "after that", "before it": สรรพนามชี้กลับไปประโยคก่อน ย้ายไปต้นประโยคแล้วไม่เป็นธรรมชาติ), `dictation` (มีข้อความเดียว) ข้อจำกัดที่ยอมรับ: `after X` ท้ายประโยคอาจขยายนามกรรม (`I like the class after lunch`) ซึ่งการย้ายเปลี่ยนความหมาย

```
WARN content/lessons/day-048.json [d048-write-03]: "Nan usually takes a train to school" can also start with "usually", but "Usually Nan takes a train to school" is not in accept, so a learner who writes it is marked wrong. Add "Usually Nan takes a train to school" to accept.
```

### `minimal-pair-accents` (warning): คู่เสียงต้องต่างกันเสียงเดียวทั้ง US และ UK
ทุก pair ใน `minimal_pair` ที่ **ทั้งสองคำมี entry ในคลัง** ต้องต่างกัน **1 หน่วยเสียงพอดี** (แทนที่/เพิ่ม/ตัด 1 เสียง) ทั้งใน IPA แบบ US และ UK (หน่วยเสียงตามตัวแยกใน `pronunciation.ts`: `tʃ`, `aɪ`, `iː` นับเป็น 1; เครื่องหมายเน้นและ `(r)` ไม่นับ; สระ + r แบบอเมริกัน `ɜːr` นับเป็นเสียงเดียว) เหตุการณ์จริง: `fast`–`fat` เป็น /fæst/–/fæt/ ใน US แต่ /fɑːst/–/fæt/ ใน UK คำที่ไม่มี entry ข้ามเงียบ ๆ (คำฝึกเสียงส่วนใหญ่ไม่ได้สอนอยู่แล้ว; `word-blocklist` ดักคำที่แย่ที่สุด) เป็น warning เพราะแม่นเท่าที่ IPA ของคลังแม่น

### `word-blocklist` (error): คำที่ไม่เหมาะกับหลักสูตรผู้เริ่มต้น
`BLOCKED_WORDS` ใน `allowlists.ts` (รายการสั้น: `hell`, `damn` และคำหยาบ/คำดูถูกชัดเจน) ห้ามปรากฏในข้อความอังกฤษที่ผู้เรียนเห็นหรือได้ยินทุกช่อง **รวมคำฝึกเสียงและ minimal pair** กับ headword และ `examples` ของคลังคำ เทียบเป็นคำเต็ม (`hello`, `shell`, `Michelle` ไม่ถูกจับ) ไม่มีข้อยกเว้นรายข้อ เลือกคำอื่น (เหตุการณ์จริง: `help`–`hell`)

### `stress-claims` (warning): การเน้นพยางค์ที่เขียนด้วยตัวใหญ่ต้องตรงกับ IPA
คำในคำสั่ง/`tipTh` ที่ใช้ตัวพิมพ์ใหญ่กลางคำบอกพยางค์เน้น (`WEEKend`, `weekEND`, `baNAna`, `thirTEEN`) ต้องตรงกับตำแหน่ง `ˈ` (primary stress) ของ IPA ในคลังอย่างน้อยหนึ่งสำเนียง และถ้า US กับ UK เน้นต่างพยางค์ (`weekend`: US /ˈwiːkend/, UK /ˌwiːkˈend/) คำสั่งต้องกล่าวถึง **ทั้งสองแบบ** ตรวจเฉพาะคำที่มี entry ในคลัง นับพยางค์จากกลุ่มสระของตัวสะกดก่อนตัวใหญ่ตัวแรก (ประมาณ จึงเป็น warning)

### `cast-facts` (warning): นิสัยของตัวละครมีคำบอกความถี่เดียวตลอดสัปดาห์
ภายในสัปดาห์เดียวกัน คนเดียวกัน + กริยา + นามที่ตามหลัง ต้องมีคำบอกความถี่เดียว (`always|usually|often|sometimes|never`) รูปที่อ่านได้: `Leo sometimes watches TV`, `Sometimes Leo watches TV`, `Rose is never late`; ผู้กระทำคือชื่อใน `PROPER_NAMES`, `He/She` ตามหลังประโยคที่มีชื่อเดียว, หรือ `I` ที่มีผู้พูดชื่อเดียว (`I am Leo`) / ป้าย `Nan:` (เหตุการณ์จริงที่เกิดทุกสัปดาห์: Leo `often` กับ `sometimes` ดูทีวี, Dan `often` กับ `always` มาถึงเช้า) ไม่อ่านตัวอย่างในการ์ด `grammar_note` (สอนรูปแบบ ไม่ใช่ข้อเท็จจริงของตัวละคร) ตรวจไม่ได้: ความถี่ที่เขียนหลังกริยา (`watches TV sometimes`), วลีความถี่ (`twice a week`), นิสัยเดียวกันที่ใช้กริยา/นามต่างกัน, `they/we`, และข้ามสัปดาห์

```
WARN content/lessons/day-047.json [d047-read-01]: "Leo" watch tv has two frequencies in days 43-49: "often" in content/lessons/day-044.json [d044-read-01] text ("Leo often watches TV") but "sometimes" in content/lessons/day-047.json [d047-read-01] text ("Leo sometimes watches TV"). Within one week a character's habit keeps one frequency adverb: change one of them.
```

### `vocab-spelling`: หัวคำที่มีสะกดสองแบบต้องบอกอีกแบบใน `forms`
หัวคำ (คำเดียว) ที่อยู่ในตารางอังกฤษ/อเมริกัน (`spelling.ts`) ต้องมีสะกดอีกแบบใน `forms`: `usSpelling` สำหรับหัวคำแบบอังกฤษ (`colour` → `"usSpelling": "color"`) หรือ `ukSpelling` สำหรับหัวคำแบบอเมริกัน เป็น **error** เพราะตารางเป็นตัวตัดสิน ไม่มีดุลยพินิจ (ค่าผิดหรือใช้คีย์ผิดฝั่งก็ error) หัวคำหลายคำไม่ถูกตรวจ และหัวคำฝั่งอเมริกันที่เป็นคำถูกต้องของอังกฤษอีกความหมายหนึ่งด้วย (`practice` นาม, `tire` กริยา, `license` กริยา, `program` ซอฟต์แวร์, `meter` อุปกรณ์; `isSenseDependent` ใน `spelling.ts`) ไม่ถูกบังคับ เพราะ entry อาจหมายถึงอีกความหมาย (ฝั่งอังกฤษ `tyre`/`licence`/`programme`/`metre`/`practise` ยังถูกบังคับ)

```
ERROR content/vocab/oxford-3000/a1.json [v-colour]: "colour" is a UK spelling in the UK/US table (src/lib/answers/spelling.ts), but forms has no usSpelling. Add "usSpelling": "color" to its forms (and remove "ukSpelling" if it is there).
```

### `vocab-forms`: adjective ต้องลงรูปเปรียบเทียบ
adjective ทุกคำใน `forms` ต้องมี `comparative` และ `superlative` (ให้ `taught-words` รู้ว่า `bigger` คือ `big`) หรือ `"gradable": "no"` ถ้าเทียบไม่ได้ (`dead`)

```
ERROR content/vocab/oxford-3000/a1.json [v-tall]: adjective "tall" has no forms.comparative / forms.superlative. Add them (e.g. "comparative": "bigger", "superlative": "biggest") or, for an adjective that cannot be compared, "gradable": "no".
```

เมื่อ `taught-words` พบคำที่ดูเหมือนรูปผันของคำที่สอนแล้ว (เช่น `bigger`, `hopping`) ข้อความจะบอกให้เติมรูปนั้นใน `forms` ของ entry ไม่ใช่ใส่ allowlist

### `checkpoint`: แบบทดสอบประจำเดือน

กฎที่อ่านข้อความของผู้เรียน (`taught-words`, `grammar-not-yet`, `pronunciation`, `sound-words`, `arrange-words`, `arrange-question`, `answer-forms`, `thai-names`) มองแบบทดสอบเป็นข้อความของ "วัน `afterDay`" (`ctx.units` ใน `rules/context.ts`) จึงใช้ได้เฉพาะคำและไวยากรณ์ที่สอนถึงวัน A ส่วน `cast-consistency`/`cast-props` (ดูตามสัปดาห์) และ `vocab-used` (ไม่มีคำใหม่) ไม่รันกับแบบทดสอบ กฎของกลุ่ม `checkpoint` เอง (`rules/checkpoint.ts`) คือ:
- ชื่อไฟล์ `checkpoint-XXX.json` ตรงกับ `afterDay`; ต้องมี `content/lessons/day-<A>.json` (ไม่งั้นไม่มีทางปลดล็อกแบบทดสอบ)
- ID ของทุกข้อเป็น `cXXX-<skill>-NN` โดย XXX = `afterDay` (`d…` ในไฟล์แบบทดสอบ = error)
- หนึ่งทักษะมีได้หนึ่ง section; `weight` รวมทุก section = 100
- section ที่ `weight > 0`: มีอย่างน้อย 3 ข้อ และทุกข้อเป็นชนิดตรวจอัตโนมัติ (`minimal_pair`, `listen_choose`, `dictation`, `read_passage`, `arrange_words`, `fill_blank`, `translate_th_en`, `vocab_match`); section ที่ `weight = 0`: ทุกข้อเป็นชนิดประเมินตัวเอง (`repeat_after_me`, `shadowing`, `speak_answer`) ห้ามปนกัน
- ห้ามทุกที่: `phoneme_intro`, `grammar_note` (checkpoint ทดสอบ ไม่สอน), `free_write`, `roleplay`, `spell_word`, `use_in_sentence`
- ไม่มีคำใหม่: ไม่มีช่อง `vocab` (schema ปฏิเสธ), `read_passage` ห้ามมี `glossary` (ช่องทางเดียวที่ `taught-words` ยอมให้ใช้คำที่ยังไม่สอน), `vocab_match` อ้างได้เฉพาะคำที่สอนในวัน ≤ A
- ทุก `minimal_pair` และทุกข้อใน section `pronunciation` ต้องมี `phonemes` (แบบทดสอบไม่มี `phoneme_intro` ให้ยืมรหัสเสียง) และทุกรหัสต้องเคยปรากฏในบทวัน ≤ A (กันพิมพ์ผิด)
- `reviewDays` ไม่ซ้ำกันใน section เดียวกัน (`day 1 is listed twice`), ทุกวัน ≤ A, มีไฟล์บท และบทนั้นมี section ของทักษะเดียวกัน (ลิงก์ฝึกซ่อมจึงไม่พัง)
- warning (ไม่ทำให้ check ล้ม): เสียงที่ `phoneme_intro` สอนในวัน A−29..A แต่ไม่มีข้อไหนของแบบทดสอบติดแท็ก; ข้อที่ข้อความหลัก (`audioText`, `text`, `answer`, `th`) ซ้ำกับข้อในบทวัน ≤ A (เทียบแบบไม่สนตัวพิมพ์/วรรคตอน); `estimatedMinutes` นอก 20–45

### รายงานใน CI
`make validate` เขียนรายงาน (จำนวนและ warning) ลง `.content-validate-summary.md` และ CI ต่อท้ายไฟล์นี้ใน job summary ของ GitHub เพื่อให้ผู้ตรวจ PR เห็น warning (warning ไม่ทำให้ check ล้ม) เมื่อรันนอก CI ตั้งตัวแปร `CONTENT_VALIDATE_SUMMARY=<ไฟล์>` หรือ `GITHUB_STEP_SUMMARY` ได้เอง

## Checkpoint

แบบทดสอบประจำเดือน ทำหลังจบวัน A = 30, 60, … 360 (หนึ่งไฟล์ต่อครั้ง) อยู่ที่ `content/checkpoints/checkpoint-XXX.json` (XXX = A สามหลัก) schema อยู่ที่ `src/lib/content/checkpoint-schema.ts` และใช้ exercise type เดิม (ไม่มี type ใหม่) แผนทั้งหมดอยู่ที่ [plans/checkpoint-plan.md](plans/checkpoint-plan.md)

| field | type | หมายเหตุ |
|---|---|---|
| `afterDay` | number | 30, 60, … 360 ต้องตรงกับชื่อไฟล์ |
| `cefr` | `preA1` \| `A1` … | |
| `title` | `{ en, th }` | |
| `estimatedMinutes` | number | |
| `sections` | `CheckpointSection[]` | อย่างน้อย 1 |

`CheckpointSection` = `Section` (ด้านล่าง) บวก (ยัง strict เหมือนเดิม: key เกินผิด):

| field | type | หมายเหตุ |
|---|---|---|
| `weight` | จำนวนเต็ม 0–100 | สัดส่วนของคะแนนรวม; รวมทุก section = 100; `0` = แสดงแต่ไม่นับคะแนน (ส่วนพูดที่ผู้เรียนประเมินตัวเอง) |
| `reviewDays` | จำนวนเต็ม 1–365 จำนวน 1–4 ค่า | วันที่เรียนจบแล้วซึ่ง section ทักษะเดียวกันถูกเสนอเป็นการเล่นซ้ำเพื่อฝึกซ่อม |

ข้อสังเกต:
- ไม่มีช่อง `vocab`, `day`, `phase`, `week`, `objectives` แบบทดสอบไม่สอนคำใหม่และไม่ใช่วันเรียน
- ID `cXXX-<skill>-NN` ห้ามเปลี่ยนความหมายของ ID เดิมหลังมีคนสอบแล้ว (ผลเก่าถูกตรึง แต่รอบสอบที่ทำค้างไว้ถามตาม ID ในไฟล์รุ่นใหม่; แผน R5) แก้ข้อสอบให้เพิ่ม ID ใหม่แทน
- ห้ามใส่ไฟล์จริงใน `content/checkpoints/` จนกว่าหน้าจอทำแบบทดสอบจะ merge แล้ว (แผน ข้อ 5 PR 7): มีไฟล์ = server ล็อกวัน A+1 จนกว่าจะสอบจบ
- ตัวอย่างเล็กที่ผ่านกฎทั้งหมดอยู่ที่ `checkpointFixture` ใน `src/lib/answers/test-content.ts` (ใช้ในเทสต์เท่านั้น)

## คลังบทฝึกเสียง: `content/drills/phoneme-<code>.json`

บทพัฒนาจุดอ่อนมุม **เสียง** (docs/PROGRESS.md 3.1) ดึงข้อจากไฟล์นี้ หนึ่งไฟล์ต่อหนึ่งรหัสเสียง `<code>` = รหัสเดียวกับ `phoneme_intro.phoneme` ในบทเรียน (ตัวอักษรเล็กล้วน เช่น `th` สำหรับ /θ/) เพราะจุดอ่อนเสียงมาจาก tag `phoneme:<code>` ของ attempt ในบทเรียน schema อยู่ที่ `src/lib/content/schema.ts` (`phonemeDrillSchema`) loader คือ `loadPhonemeDrill` (`loader.ts`) และ `getPhonemeDrill` (`repo.ts`, คืน null เมื่อไม่มีไฟล์) โฟลเดอร์ไม่บังคับ: เสียงที่ไม่มีไฟล์แสดง "ยังไม่มีบทฝึกเรื่องเสียง" ใช้ exercise type เดิมเท่านั้น (ไม่มี component ใหม่)

```json
{
  "phoneme": "th",
  "ipa": "/θ/",
  "contrast": ["/t/", "/s/", "/f/"],
  "title": { "en": "The sound /θ/", "th": "เสียง /θ/" },
  "tipTh": "แลบปลายลิ้นออกมาระหว่างฟันบนกับฟันล่าง แล้วเป่าลม ... คนไทยมักออกเป็น ท หรือ ส",
  "glossary": { "tenth": { "ipa": { "us": "/tenθ/", "uk": "/tenθ/" }, "th": "ที่สิบ" } },
  "exercises": [
    { "id": "pth-pair-01", "type": "minimal_pair", "difficulty": 1, "phonemes": ["th"],
      "instruction": { "th": "ฟังแล้วเลือกคำที่ได้ยิน" }, "pairs": [{ "a": "three", "b": "tree", "answer": "a" }] },
    { "id": "pth-listen-01", "type": "listen_choose", "difficulty": 2, "phonemes": ["th"], "instruction": { "th": "..." },
      "audioText": "tree", "question": { "en": "Which word do you hear?", "th": "ได้ยินคำไหน" }, "choices": ["three", "tree", "free"], "answer": 1 },
    { "id": "pth-say-01", "type": "repeat_after_me", "difficulty": 1, "phonemes": ["th"], "instruction": { "th": "ฟังแล้วพูดตาม" },
      "text": "three", "ipa": "/θriː/" }
  ]
}
```

| field | type | หมายเหตุ |
|---|---|---|
| `phoneme` | ตัวอักษรเล็ก | ต้องตรงกับชื่อไฟล์ |
| `ipa` | สัญลักษณ์เดียวในทับ เช่น `/θ/` หรือ **ลำดับเสียง** เช่น `/st/`, `/ɪz/` | เสียงของไฟล์ตามที่บทเรียนเขียน (IPA US) ต้องเป็นสัญลักษณ์หนึ่งใน `phoneme_intro.ipa` ของรหัสนี้ |
| `ipaUk` | สัญลักษณ์ในทับ (ไม่บังคับ) | สัญลักษณ์ UK ของเสียงเดียวกัน เมื่อคลังเขียนต่างจาก US เช่น `aa`: `ipa` `/ɑː/` + `ipaUk` `/ɒ/` (hot = /hɑːt/ US, /hɒt/ UK), `ou`: `/oʊ/` + `/əʊ/` ห้ามซ้ำกับ `ipa` และต้องมีจำนวนหน่วยเสียงเท่ากับ `ipa` (schema) ตรวจกับคลังด้วย **เสียงข้างมากชัดเจน**: คำ "ตรวจได้" = คำตัวอย่างของ `phoneme_intro` รหัสนี้ที่มี entry ในคลังและ IPA US มี `ipa` (คำที่ไม่มี entry ไม่นับ) มี `ipaUk`: ต้องตรวจได้ **≥ 2 คำ** และ **≥ 2/3** ของคำเหล่านั้นมี `ipaUk` ใน IPA UK ไม่มี `ipaUk`: ถ้าตรวจได้ ≥ 2 คำและ ≥ 2/3 **ไม่มี** `ipa` ใน IPA UK ตัวตรวจบอกให้ใส่ (เช่น "declare ... "ipaUk": "/ɒ/"") (`PHONEME_DRILL_IPAUK_MIN_WORDS`, `PHONEME_DRILL_IPAUK_MAJORITY`) เหตุผล: คำตัวอย่างที่เพิ่มทีหลังคำเดียว (dance, bath ใน `ae`; father ใน `aa`) ต้องไม่พลิกผลของไฟล์ |
| `alsoIpa` | สัญลักษณ์ในทับ อย่างน้อย 1 (ไม่บังคับ) | ลำดับเสียงอื่นที่บทเรียนสอนคู่กับ `ipa` และไฟล์นี้ฝึกด้วย เช่น `st`: `["/sk/", "/sp/"]` ใช้ได้เฉพาะไฟล์ที่ `ipa` เป็นลำดับเสียง ทุกตัวต้องเป็นลำดับเสียงที่ `phoneme_intro.ipa` ของรหัสนี้เอ่ยถึง |
| สัญลักษณ์ทุกตัวในหัวไฟล์ (`ipa`, `ipaUk`, `alsoIpa`, `contrast`) | | ห้ามมี tie bar หรือ combining mark (`t͡ʃ`, `ɑ̃`) และห้ามมี r หลังสระ (`/ɑːr/`: ตัวตรวจอ่านสระ r ของ US เป็นสระนั้นเอง) `alsoIpa` ห้ามซ้ำกัน และต้องเป็นชนิดเดียวกับ `ipa` (เสียงควบไม่มีสระ เสียงท้ายมีสระ) (schema) |
| `contrast` | สัญลักษณ์ในทับ อย่างน้อย 1 (ไม่บังคับ) | เสียงที่คนไทยมักใช้แทน คู่คำที่ **สลับ** เสียงนี้ต้องสลับกับเสียงในรายการนี้ ทุกเสียงในรายการใช้ได้ทั้งสองสำเนียง เสียงที่ US กับ UK เขียนต่างกันจึง **ใส่ทั้งสองแบบ** (`"/oʊ/", "/əʊ/"` หรือ `"/ɑː/", "/ɒ/"`): note - not ใน `ou` สลับ /oʊ/ กับ /ɑː/ ใน US และ /əʊ/ กับ /ɒ/ ใน UK ไม่มีรายการ = สลับกับเสียงใดก็ได้ |
| `title` | `{ en, th }` | |
| `tipTh` | ไทย | วิธีทำเสียงและเสียงไทยที่มักใช้แทน แสดงในหน้าก่อนเริ่มบทฝึก |
| `glossary` | `{ [word]: { ipa: { us, uk }, th } }` (ไม่บังคับ) | คำที่ไม่มีในคลังคำศัพท์ (key = คำตัวเล็กคำเดียว) |
| `exercises` | อย่างน้อย 1 | รายการแบน ไม่มี section |

แต่ละข้อคือ exercise ปกติ ชนิด `minimal_pair`, `listen_choose` หรือ `repeat_after_me` เท่านั้น บวก:
- `id` = `p<code>-<kind>-NN` โดย kind = `pair` (minimal_pair), `listen` (listen_choose), `say` (repeat_after_me) เช่น `pth-pair-01` (`PHONEME_DRILL_ID_PATTERN`) ไม่ชนกับ `dXXX-`/`cXXX-`/`g.` และส่วนที่สองไม่มีทางเป็น `vocab` API `POST /api/attempts` รับ ID แบบนี้ **เฉพาะ** source `drill`/`retest`
- `difficulty` 1–3 (ง่าย → ยาก) บทฝึกและบททดสอบแต่ละชุดเรียงตามค่านี้
- `phonemes` **บังคับ** (ในบทเรียนไม่บังคับ) จึงเป็นตัวกำหนด tag `phoneme:` ของ attempt

ข้อตรวจได้ (มีคะแนน, ใช้ในบททดสอบได้) = `minimal_pair`, `listen_choose`; `repeat_after_me` ผู้เรียนประเมินตัวเอง จึงอยู่ในบทฝึกเท่านั้น

**รูปผันใน `glossary`:** ช่อง `forms` ของคลังเก็บแค่ตัวสะกด ไม่มี IPA รูปผันที่ไม่ใช่หัวคำ (เช่น thought รูปอดีตของ think, taught ของ teach) จึงมี IPA ได้จาก `glossary` เท่านั้นและใส่ได้ ส่วนคำที่เป็นหัวคำในคลังหรือชุดคำเสริม (มี IPA อยู่แล้ว) ใส่ใน `glossary` ไม่ได้ ค่าใน `glossary` จึงไม่มีทางทับ IPA ของคลัง

**คำที่ไม่มีในคลังคำศัพท์ (ตัดสินใจ 2026-12-07):** คำบนปุ่ม (คู่คำ, ตัวเลือก) และ `repeat_after_me` คำเดียว ต้องมี IPA ให้ตัวตรวจ: เป็นหัวคำในคลัง (รวมชุดคำเสริม) หรืออยู่ใน `glossary` ของไฟล์ (IPA US/UK + ความหมายไทย) เหตุผล: คู่คำเสียงใกล้กันที่ดีหลายคู่ไม่ใช่คำที่หลักสูตรสอน (เช่น tenth) แต่ถ้าไม่มี IPA ตัวตรวจพิสูจน์ไม่ได้ว่าคู่นั้นต่างกันที่เสียงนี้จริง จึงบังคับให้เขียน IPA เองแทนการข้ามการตรวจ **ผู้เรียนเห็นแค่คำภาษาอังกฤษบนปุ่ม** (เหมือนคู่คำในบทเรียน ซึ่งก็ใช้คำที่ยังไม่สอน) เพราะการฝึกนี้คือการฟังแยกเสียง ไม่ใช่ความหมาย ความหมายไทยใน `glossary` ยังไม่แสดงในแอป (ดู docs/FINDINGS.md) คำในประโยค (`audioText`, `repeat_after_me` หลายคำ) ต้องเป็นหัวคำ รูปผัน (`forms`) ของคำในคลัง หรืออยู่ใน `glossary`; คำขึ้นต้นตัวใหญ่กลางประโยคถือเป็นชื่อเฉพาะ; รูปย่อ 's 're 've 'll 'd 'm ตัดออกก่อนตรวจ (รูป n't ให้เขียนเต็ม)

### กฎ `phoneme-drill` (error, `src/lib/content/rules/phoneme-drill.ts`)

| กฎ | เกณฑ์ |
|---|---|
| ชื่อไฟล์ | `phoneme-<code>.json` และ `phoneme` ตรงกับ `<code>` (loader) |
| รหัสเสียง | มีบทเรียนที่ `phoneme_intro.phoneme` = รหัสนี้ และ `ipa` ของไฟล์เป็นเสียงเดียวกับของบทนั้น (ไม่งั้นจุดอ่อนเสียงนี้ไม่มีทางเกิด); `ipaUk` และ `alsoIpa` ตรวจตามตาราง field ข้างบน |
| จำนวนข้อ | **≥ 24 ข้อ** และ **≥ 16 ข้อตรวจได้** (`PHONEME_DRILL_MIN_ITEMS`, `PHONEME_DRILL_MIN_GRADED` ใน `src/lib/progress/config.ts`) |
| แท็ก | ทุกข้อมี `phonemes` ที่มีรหัสของไฟล์ |
| ID | `p<code>-<kind ตามชนิด>-NN` ไม่ซ้ำทั้ง repo (บทเรียน แบบทดสอบ และไฟล์บทฝึกอื่น; ตรวจใน `checkContent`) |
| คำ | ตามย่อหน้าข้างบน; คำใน `glossary` ต้องไม่เป็นหัวคำในคลัง และต้องถูกใช้ |
| คู่คำ | แต่ละคำเป็น **คำเดียว** (ตัวอักษรล้วน ไม่มีช่องว่าง ขีด หรือเครื่องหมาย) ที่รู้ IPA; ต้องผ่านทั้ง IPA US (ด้วยสัญลักษณ์ US ของเสียง) และ UK (ด้วย `ipaUk` ถ้ามี) **ด้วย entry คู่เดียวกันและเสียงเป้าหมายเดียวกัน** (คำพ้องรูปหลาย entry: US ผ่านด้วย entry หนึ่ง UK ผ่านด้วยอีก entry ไม่นับ) และคำที่ "มีเสียงนี้" ต้องเป็นคำเดียวกันในสองสำเนียง **เสียงเดี่ยว:** ทั้งสองคำต่างกัน **เสียงเดียว** (นับแบบเดียวกับ `minimal-pair-accents`) และเสียงที่ต่างคือเสียงของไฟล์: สลับกับเสียงใน `contrast` (ถ้ามีรายการ) หรือเพิ่ม/หายไป (ten - tenth) **ลำดับเสียง:** ดูหัวข้อ "ไฟล์ที่เสียงเป็นลำดับ" ข้างล่าง |
| สมดุลคำตอบของคู่คำ | ทั้งไฟล์ คำตอบของคู่คำทุกคู่ที่เป็น **คำที่มีเสียงนี้** ต้องอยู่ระหว่าง **35% ถึง 65%** (รวมขอบ); ข้อ `minimal_pair` ที่มี 2 คู่ขึ้นไป ต้องมีคำตอบทั้งฝั่งที่มีเสียงและไม่มีเสียง และต้องไม่ใช่ตัวอักษรเดียวกันทุกคู่ (ไม่ใช่ `a` ทั้งหมดหรือ `b` ทั้งหมด) เหตุผล: ไฟล์ /θ/ รุ่นแรกมีคำตอบเป็นคำ th ทั้ง 16 คู่ "กดคำ th เสมอ" จึงได้ 100% ในบททดสอบ |
| ตำแหน่งคำตอบของฟังแล้วเลือก | เมื่อไฟล์มี `listen_choose` **≥ 4 ข้อ** ตำแหน่งคำตอบ (`answer`) เดียวต้องไม่เกิน **50%** ของข้อเหล่านั้น เพราะตัวเล่นแสดงตัวเลือกตามลำดับในไฟล์ ไม่สุ่ม |
| สมดุลของ "ได้ยินคำไหน" | ข้อ `listen_choose` ที่คำถามไม่เอ่ยเสียงนี้ (ฟังแล้วเลือกคำที่ได้ยิน) เมื่อมี **≥ 4 ข้อ** คำตอบที่เป็นคำที่มีเสียงนี้ต้องอยู่ระหว่าง **35% ถึง 65%** |
| ฟังแล้วเลือก | ตัวเลือกแต่ละตัวเป็นคำเดียว (ลงท้าย 's ได้ เช่น father's); คำตอบต้องอยู่ใน `audioText`; ต้องมีอย่างน้อยหนึ่งตัวเลือกที่มีเสียงนี้; ถ้าคำถามเอ่ยเสียงนี้ (สัญลักษณ์ US, UK หรือของ `alsoIpa` เช่น "Which word has /θ/?") คำตอบต้องมีเสียงเป้าหมายหนึ่งตัว **ทั้งสองสำเนียง** (สัญลักษณ์ US ใน IPA US และสัญลักษณ์ UK ใน IPA UK **จาก entry เดียวกันของคำเดียวกัน**; ลำดับเสียงต้องติดกันในคำเดียว) และตัวเลือกอื่นต้องไม่มี **สัญลักษณ์ใดเลย** ของเสียงเป้าหมาย (US หรือ UK) ในสำเนียงใดเลย ตัวอย่าง `aa`: father มี /ɑː/ ทั้งสองสำเนียง (ไม่ใช่ /ɒ/ ใน UK) จึงเป็นคำตอบไม่ได้ car มี /ɑː/ ใน US และ bath มี /ɑː/ ใน UK จึงเป็นตัวลวงไม่ได้ ไฟล์เสียงท้าย: ดู "ไฟล์ที่เสียงเป็นลำดับ" |
| ไม่ซ้ำ | คู่คำเดียวกัน (สลับลำดับก็นับ), `audioText` เดียวกัน หรือข้อความพูดตามเดียวกัน ห้ามมีสองครั้งในไฟล์; ห้ามมีข้อที่เหมือนข้อในบทเรียนหรือแบบทดสอบ (เทียบเนื้อหา ไม่นับ id, instruction, แท็ก, difficulty) |
| กฎเสียงของบทเรียน | `pronunciation` (heteronym, จำนวนคำใน IPA, เสียงที่ instruction เอ่ย), `phoneme-tags` (เสียงของแท็กต้องอยู่ใน IPA ของข้อ), `sound-words`, `word-blocklist` รันกับไฟล์บทฝึกด้วย (คลังรวมชุดคำเสริมและ `glossary`) รายงานด้วยชื่อกฎเดิม |

"คำที่มีเสียงนี้" ของกฎสมดุล = คำที่มีสัญลักษณ์ใดของเสียงเป้าหมาย (US หรือ UK) ในสำเนียงใดก็ได้ (ลำดับเสียงต้องครบและติดกันในคำเดียว; ไฟล์เสียงท้าย = คำ + ส่วนท้ายจริงเท่านั้น) โค้ดที่อ่านเสียงของไฟล์มีที่เดียว: `src/lib/content/rules/drill-sound.ts`

### ไฟล์ที่เสียงเป็นลำดับ (2026-12-07)

`ipa` ที่มีมากกว่าหนึ่งหน่วยเสียง (นับด้วย `ipaTokens`: `/tʃ/`, `/oʊ/`, `/ɑː/` นับเป็นหนึ่ง) คือ **ลำดับเสียง** ไม่ต้องมี field บอก ลำดับที่ไม่มีสระคือ **เสียงควบ** (`/st/`, `/ld/`, `/ŋk/`, `/θr/`) ลำดับที่มีสระคือ **เสียงท้าย** (`/ɪz/`, `/ɪd/`) หนึ่งไฟล์ต่อหนึ่งรหัสบทเรียน: `ipa` = ลำดับแรกที่บทสอน ลำดับอื่นของบทเดียวกันใส่ `alsoIpa` ได้ (บท 43 สอน /st/ /sk/ /sp/ พร้อมกัน จุดอ่อน `phoneme:st` จึงควรฝึกทั้งสาม; แยกไฟล์ไม่ได้เพราะแท็กของบทมีรหัสเดียว)

คู่คำผ่าน (แต่ละสำเนียง แต่ละเสียงเป้าหมาย S) เมื่อคำหนึ่ง W มี S ติดกันที่ตำแหน่ง i และอีกคำ V = เสียงของ W ก่อน i + **T** + เสียงของ W หลัง S โดยนับเสียงแบบ `minimal-pair-accents` (สระ + r ท้ายพยางค์ของ US เป็นเสียงเดียว) และ T เป็นอย่างใดอย่างหนึ่ง:

| ชนิด | T ที่รับ | ตัวอย่าง |
|---|---|---|
| เสียงควบ | S ที่ **หายไปหนึ่งเสียง** | stop - top, stay - say, cold - coal, cold - code, went - when, went - wet, think - thing, think - thick |
| เสียงควบ | S ที่ **สลับหนึ่งเสียง** กับเสียงที่ **อยู่ใน `contrast`** (ไม่มีรายการ = สลับไม่ได้เลย: stop - slop, stay - slay ไม่ผ่าน) | three - tree ใน `/θr/` ที่มี `/t/`; sent - send ใน `/nt/` ที่มี `/d/` (t ของ nt สลับกับ d) |
| เสียงควบ | S ที่ **แทรก /ə/** ระหว่างสองเสียงของมัน | sport - support (/sp/) |
| เสียงท้าย | S ต้องอยู่ **ท้ายคำ** W และ T = **ไม่มีอะไร** หรือ **เสียงเดียว** ที่อยู่ใน `contrast` | watch - watches, want - wanted; watches - watched (`/t/`), wanted - wants (`/s/`) |

ทุกอย่างนอก S ต้องเหมือนกันทั้งสองคำ (stop - step, stops - stop, stop - shop ไม่ผ่าน) และ think - thin ไม่ผ่าน (ŋk เป็น n คือต่างสองเสียง) **entry ที่มีหลายคำ** (IPA หรือตัวสะกดมีช่องว่าง เช่น "this is") ไม่ผ่านเลย และลำดับเสียงไม่นับข้ามขอบคำ ไฟล์เสียงเดี่ยว (`ipa` หนึ่งหน่วยเสียง) ใช้กฎเดิมทุกอย่าง

**ไฟล์เสียงท้าย (`iz`, `id`): ส่วนท้ายจริง = เสียง + ตัวสะกด** (`src/lib/content/rules/drill-ending.ts`) เสียงอย่างเดียวแยก -es / -ed ออกจากคำธรรมดาที่บังเอิญลงท้ายเหมือนกันไม่ได้ (his /hɪz/, kid /kɪd/, rapid /ˈræpɪd/) คำหนึ่ง "มีส่วนท้าย" เมื่อมี **ต้นคำ** ในคลังหรือ `glossary` ที่ได้จากการตัดตัวสะกด -s, -es, -d, -ed (y → ies/ied, พยัญชนะซ้ำ เช่น quizzes) และ entry หนึ่งของคำ = entry หนึ่งของต้นคำ + ส่วนท้าย **ทั้ง IPA US และ UK** (watches = watch + /ɪz/, decided = decide + /ɪd/)
- คำที่ลงท้ายด้วยเสียงนั้นแต่ไม่ใช่ต้นคำ + ส่วนท้าย (his, is, kid, did, rapid) **ห้ามใช้ในไฟล์นี้** ทั้งเป็นคำตอบ ตัวลวง และคำในคู่ ตัวตรวจแจ้ง error ("ends in /ɪd/ but is not a word + the ending") เหตุผล: เป็นคำตอบก็ไม่ใช่ส่วนท้ายที่ฝึก เป็นตัวลวงก็มีเสียงเดียวกับคำตอบ
- คำที่มีเสียงนั้นกลางคำ (middle /ˈmɪdl/) ไม่มีส่วนท้าย จึงเป็นตัวลวงได้
- คู่คำของไฟล์เสียงท้ายต้องเป็นต้นคำกับต้นคำ + ส่วนท้าย **ตามตัวสะกดด้วย** (wait - waited) หรือสองรูปของต้นคำเดียวกัน (watches - watched) rapid - rap, stupid - stoop ไม่ผ่าน

### กฎของข้อในไฟล์บทฝึกเสียง (`src/lib/content/rules/phoneme-drill-items.ts`, 2026-12-07)

| กฎ | เกณฑ์ |
|---|---|
| `phoneme-drill-instruction` (error; ระดับตั้งที่ `PHONEME_DRILL_INSTRUCTION_SEVERITY`) | `minimal_pair` ที่ instruction (th + en) **เอ่ยสัญลักษณ์ /…/** ต้องเอ่ยทุกเสียงที่คู่ของข้อนั้นต่างกัน อ่านจาก IPA **US**: ไฟล์เสียงเดี่ยว = เสียงอีกตัวของการสลับ (price - prize: /z/) หรือเสียงของไฟล์เมื่อเป็นการเพิ่ม/หาย (four - force: /s/); เสียงควบ = เสียงที่หาย (wild - wide: /l/), เสียงที่ถูกสลับกับเสียง contrast ที่มาแทน, หรือ /ə/; เสียงท้าย = ส่วนท้ายทั้งหมด (/ɪz/) และส่วนท้ายเสียงเดียวที่มาแทน (watches - watched: /ɪz/ /t/) การเอ่ยลำดับเสียงทั้งตัว (/ld/, /ɪz/) ครอบคลุมเสียงในลำดับและ /ə/ แต่ไม่ครอบคลุมเสียง contrast; สระ r ของ US นับเป็นสระนั้น instruction ที่ไม่เอ่ยสัญลักษณ์ไม่ตรวจ (เครื่องอ่านความหมายภาษาไทยไม่ได้) |
| `phoneme-drill-hard-finals` (error, เฉพาะไฟล์ลำดับเสียง) | คู่คำที่ต่างกันที่พยัญชนะท้ายซึ่งเสียงสังเคราะห์ออกเบา ตัดสินจาก entry แรกของแต่ละคำทั้ง IPA US และ UK (เอาชั้นที่ยากกว่า) **C:** เสียงสุดท้ายของคำที่ยาวกว่าคือ /d/ หลัง /l/ แล้วหาย (hole - hold, call - called), /t/-/d/ สลับที่เสียงสุดท้าย (send - sent, build - built), /l/ หายหลังสระ r หรือ /oʊ/ /əʊ/ (word - world, code - cold) **B:** เสียงสุดท้ายของคำที่ยาวกว่าคือ /t/ หรือ /k/ หลัง /n/ /ŋ/ /s/ แล้วหาย (when - went, thing - think, guess - guest) คู่ของข้อ = คู่ใน `minimal_pair` หรือคำตอบของ `listen_choose` กับตัวเลือกอื่นแต่ละตัว **ข้อหนึ่งมีคู่ B หรือ C ได้ไม่เกิน 1 คู่**; ต่อไฟล์ ข้อที่มีคู่ B ≤ **4** (`PHONEME_DRILL_HARD_B_MAX`) ข้อที่มีคู่ C ≤ **2** (`PHONEME_DRILL_HARD_C_MAX`; `ld` ≤ **4**, `PHONEME_DRILL_HARD_C_MAX_BY_CODE`) **ข้อยกเว้นในประโยค:** /d/ หลัง /l/ ที่คำถัดไปขึ้นต้นด้วยสระ ("They called us.") ต่อเสียงกับสระ ได้ยินชัด จึงไม่นับ เหตุผล: บททดสอบ 8 ข้อต้องถูก 7 จำนวนข้อยากต่อไฟล์จึงสำคัญ และคู่ยากสองคู่ในข้อเดียวที่ฟังถูกคู่ละ 70% ถูกพร้อมกันแค่ 49% **ไม่เห็น:** บริบทในประโยคนอกจากข้อยกเว้นข้างบน, การเน้นเสียง, เสียงเบากลางคำ, entry อื่นของคำพ้องรูป, พยัญชนะท้ายเบาแบบอื่นที่ไม่อยู่ในกลุ่ม (/z/ ท้ายคำ, /p/ หลัง /m/) |

**นอกขอบเขต:** รหัส `stress`, `intonation`, `schwa` และรหัสเฉพาะคำของบทหลังๆ (`have`, `seen`, `-ed`, `just`, `been`, `used to` ฯลฯ) ไม่ใช่หน่วยเสียงหรือลำดับเสียงที่คู่คำแยกได้ ไม่มีไฟล์ และคงข้อความ "ยังไม่มีบทฝึกเรื่องเสียง"

ค่าที่ใช้อยู่ใน `src/lib/progress/config.ts`: `PHONEME_DRILL_ANSWER_BAND` = [0.35, 0.65], `PHONEME_DRILL_BALANCE_MIN_ITEMS` = 4, `PHONEME_DRILL_MAX_SAME_INDEX` = 0.5 (กฎ `checkPhonemeDrillBalance`)

**ไฟล์ที่โหลดไม่ได้:** `getPhonemeDrill` จำความล้มเหลวไว้ 60 วินาทีใน production (`PHONEME_DRILL_FAILURE_TTL_MS`, log ครั้งเดียวต่อรอบ) และอ่านไฟล์ครั้งเดียวต่อ request หน้าจอแสดงเหมือนไม่มีไฟล์ ("ยังไม่มีบทฝึกเรื่องเสียง") ส่วน `POST /api/attempts` ที่มีคำตอบบทฝึก/บททดสอบของเสียงนั้นตอบ **503** ทั้ง request (คิว offline ส่งใหม่ ไม่มีคำตอบถูกปฏิเสธถาวร และไม่มีอะไรถูกบันทึกครึ่งๆ) ไม่มีไฟล์เลย = ปฏิเสธ `not_in_session` เหมือนเดิม

**เลขคณิตของ 24 / 16:** รอบหนึ่งของวัน (`planRound`) = บทฝึก 8–12 ข้อ (ข้อตรวจได้เข้าได้เฉพาะเมื่อยังเหลือข้อตรวจได้ ≥ 8 ไว้ให้บททดสอบ) + บททดสอบ 8 ข้อตรวจได้ที่ไม่ซ้ำกับบทฝึก รอบแรกต้องการแค่ ≥ 16 ข้อที่มี ≥ 8 ข้อตรวจได้ เกณฑ์ ≥ 16 ข้อตรวจได้มีไว้ให้บททดสอบ 8 ข้อสุ่ม (ตาม seed ของวัน) จากอย่างน้อย 16 ข้อ จึงไม่ใช่ 8 ข้อเดิมทุกวัน **ไฟล์ 24 ข้อรับประกันได้ 1 รอบต่อวันเท่านั้น** เพราะรอบหนึ่งใช้ได้ถึง 12 + 8 = 20 ข้อ เหลือ 4 ข้อ ไม่พอรอบสอง (ข้อความใน PROGRESS.md เดิม "ฝึก 2 รอบ + ทดสอบ 8" ไม่ตรงกับ `planRound`) รอบที่สองรับประกันได้เมื่อมี ≥ 36 ข้อ ที่ตรวจได้ ≥ 28 ข้อ ถ้ารอบที่สองทำไม่ได้ หน้าแสดง "ข้อยังไม่พอ" เหมือนมุมอื่น

## VocabItem

คลังคำศัพท์อยู่ที่ `content/vocab/oxford-3000/<level>.json`, `content/vocab/oxford-5000/b2-c1.json` และ `content/vocab/outside-oxford/<level>.json` (คำที่ไม่อยู่ในรายการ Oxford, list `"none"`) (ชุดคำเสริมนอกบทเรียน: `content/vocab/oxford-3000-bonus/<level>.json` รูปแบบเดียวกัน ดูหัวข้อ "ชุดคำเสริม" ข้างล่าง) แต่ละไฟล์เป็น array ของ VocabItem รายละเอียดแผนคำศัพท์ดูได้ที่ [VOCABULARY.md](VOCABULARY.md)

| field | type | หมายเหตุ |
|---|---|---|
| `id` | string | `v-<word>` ถ้าคำเดียวกันมีหลายชนิดให้ต่อท้ายด้วย pos เช่น `v-book-verb` |
| `word` | string | headword ตามรายการ Oxford |
| `pos` | string | ชนิดของคำตามรายการ Oxford (noun, verb, adjective, ...) |
| `oxford` | `{ list: "3000" \| "5000" \| "none", level: "A1" \| "A2" \| "B1" \| "B2" \| "C1" }` | `"none"` = ไม่อยู่ในรายการ Oxford (ตรวจกับรายการจริงด้วย `pnpm vocab:oxford`) และ `level` เป็นระดับที่หลักสูตรประเมินเอง; ระดับที่สูงกว่า `cefr` ของบทที่สอนเป็นแค่ตัวเลขในสรุปของตัวตรวจ ไม่ใช่ error (เจ้าของตัดสิน 2026-12-06, VOCABULARY.md 6 ข้อ 3); หน้า /progress นับคำเหล่านี้เป็นแถว "นอก Oxford 3000" แยกจากระดับ CEFR |
| `ipa` | `{ us, uk }` | |
| `th` | string | คำแปลไทย (เขียนเอง) |
| `topics` | `string[]` | อย่างน้อย 1 หมวด ตามรายการใน VOCABULARY.md |
| `examples` | `{ en, th }[]` | ประโยคตัวอย่าง (เขียนเอง) อย่างน้อย 1 ประโยค |
| `collocations` | `string[]?` | กลุ่มคำที่มักใช้ด้วยกัน |
| `forms` | `object?` | รูปผัน เช่น `plural`, `past`, `pastParticiple`, `comparative`, `superlative`; สะกดอีกแบบ `usSpelling` (หัวคำเป็นอังกฤษ: `colour` → `"color"`) หรือ `ukSpelling` (หัวคำเป็นอเมริกัน: `mom` → `"mum"`) ซึ่งนับเป็นรูปของคำนี้ใน `taught-words` เหมือน `plural`; `gradable: "no"` เป็นเครื่องหมาย ไม่ใช่รูปคำ UI ของแฟลชการ์ดไม่แสดง `forms` |

```json
{ "id": "v-meet", "word": "meet", "pos": "verb",
  "oxford": { "list": "3000", "level": "A1" },
  "ipa": { "us": "/miːt/", "uk": "/miːt/" },
  "th": "พบ, เจอ, ได้รู้จัก", "topics": ["greetings"],
  "examples": [{ "en": "Nice to meet you, Ann.", "th": "ยินดีที่ได้รู้จักนะ แอน" }],
  "forms": { "past": "met", "pastParticiple": "met" } }
```

## ชุดคำเสริม (bonus word decks): `content/vocab/oxford-3000-bonus/<level>.json`

คำของ Oxford 3000 ที่หลักสูตร 365 วันไม่ได้สอน (ประมาณ A1 ~100, A2 ~250, B1 ~385, B2 ~515 คำ) ผู้เรียนเรียนเองจากหน้า `/practice` → `/bonus` ทีละ 10 คำ แล้วคำเข้าคิวทวนคำศัพท์เหมือนคำในบทเรียน (ดู [VOCABULARY.md](VOCABULARY.md#8-ชุดคำเสริม-bonus-word-decks))

**ไฟล์:** 4 ไฟล์เท่านั้น `a1.json`, `a2.json`, `b1.json`, `b2.json` แต่ละไฟล์เป็น array ของ [VocabItem](#vocabitem) **รูปแบบเดียวกับคลังคำทุกช่อง** (ไม่มีช่องเพิ่ม) **ลำดับในไฟล์ = ลำดับที่ผู้เรียนเจอ** (แอปหยิบ 10 คำถัดไปตามลำดับไฟล์) จึงให้วางคำที่ใช้บ่อยและง่ายไว้ก่อน และวางคำที่ตัวอย่างของคำอื่นอ้างถึงไว้ก่อนคำนั้นถ้าทำได้

**กฎที่ตัวตรวจบังคับ (error ทั้งหมด):**
1. `oxford.list` = `"3000"` และ `oxford.level` ตรงกับชื่อไฟล์ (`a2.json` → `"A2"`) ชื่อไฟล์อื่นในโฟลเดอร์นี้เป็น error (`bonus-words`)
2. `id` ตามกฎเดิม (`v-<slug(word)>` หรือ `v-<slug(word)>-<slug(pos)>`) และไม่ซ้ำกับ id ใดในคลังทั้งหมด (คลังบทเรียน + ชุดคำเสริม) **ถ้าคลังบทเรียนมี headword นี้อยู่แล้ว (pos อื่น) id ต้องเป็น `v-<word>-<pos>`** เช่น `v-address-verb`, `v-like-preposition`, `v-may-modal-verb` (pos ที่มีเว้นวรรคใช้ขีด แบบเดียวกับคลัง) (`bonus-words`)
3. **headword + pos ห้ามซ้ำ** ทั้งคลังบทเรียนและทุกชุดรวมกัน ไม่สนตัวพิมพ์ใหญ่เล็ก (`bonus-words`) ผลคือ (การตัดสินใจของผู้ดูแล 2026-12-06):
   - **A.** headword ที่ตรงกับค่าใน `forms` ของคำในคลังบทเรียน (`best` = superlative ของ `good`, `him` ของ `he`, `broken` ของ `break`) ถือว่าสอนแล้วในรูปนั้น **ไม่ทำการ์ด** (error) ยกเว้นรูปที่เท่ากับ headword ของ entry นั้นเอง (`run` เป็น pastParticiple ของ `run`): แถวนั้นคือ pos อื่นของคำเดิม เข้าข้อ B
   - **B.** headword เดียวกับคำที่สอนแล้ว **แต่ pos ต่างกัน เขียนได้** (`address` verb ข้าง `v-address` noun, `like` preposition ข้าง `v-like` verb, `kind` noun ข้าง `v-kind` adjective) ทำแบบเดียวกับคู่ที่มีอยู่แล้วในคลัง (`v-ring` / `v-ring-noun`): `th`, ตัวอย่าง, `forms`, `ipa` ต้องเป็นของ **pos นี้** และ `th` ต้องต่างจากคำแปลของคำที่สอนแล้ว (`gloss-unique` ตรวจ: ซ้ำตรงตัว = error, ซ้ำเมื่อตัดวงเล็บ = warning ที่ต้องแก้) ใส่ pos ไว้ใน `th` ก็ได้ถ้าช่วยแยก (`กล่าวปราศรัย (กริยา)`)
   - headword + pos เดียวกับคำที่สอนแล้ว แต่เป็นอีกความหมาย (`bank` = ริมฝั่งแม่น้ำ, `race` = เชื้อชาติ, `ring` แถวที่สอง) **เขียนเป็นคำเสริมไม่ได้** (ผิดข้อนี้) รอผู้ดูแลตัดสิน
   - ค่าใน `forms` ของคำเสริมห้ามตรงกับ headword ในคลังบทเรียน
   - **C.** คำไวยากรณ์ที่บทเรียนใช้ตั้งแต่วันแรกแต่ไม่มี entry (`a`/`an`, `the`, `I`, `you`, `and`, `of`, `at`, `it`, `my`, `or`, `what`, `who`) เขียนเป็นคำเสริม A1 ปกติ ใช้ pos ตามรายการ Oxford (`indefinite article`, `definite article`, `pronoun`, ...) `a` กับ `an` เป็น entry เดียว (`word: "a"`, id `v-a`) บอกเรื่อง `an` ไว้ใน `th` เช่น `หนึ่ง (หน้าเสียงสระใช้ an)`
   - หน้าจอ: ถ้า headword มีมากกว่า 1 entry ในคลัง + ชุดคำเสริม หน้าเรียน `/bonus` และการ์ดทวน (ด้านที่มีคำอังกฤษ) แสดงชนิดคำเป็นไทยใต้คำ (`คำกริยา`, `คำนาม`; ตาราง `src/lib/content/pos-label.ts`)
4. บทเรียนและแบบทดสอบ **ห้ามอ้าง id ของคำเสริม** (ทั้งใน `vocab` และใน `vocab_match` / `spell_word` / `use_in_sentence`) ถ้าจะสอนคำนั้นในบทเรียน ให้ย้าย entry ไปไฟล์ `content/vocab/oxford-3000/<level>.json` ก่อน (`bonus-words`)
5. **ประโยคตัวอย่าง (`examples[].en`) ใช้ได้เฉพาะ** (`bonus-examples`):
   - คำที่หลักสูตรสอนแล้ว **ถึงวันที่ชุดนั้นเปิด** (A1: วันที่ 60, A2: 150, B1: 270, B2: 365; ค่าจาก `BONUS_UNLOCK_AFTER_DAY` ใน `src/lib/bonus/config.ts`) และรูปของมันที่ลงไว้ใน `forms` ของคำนั้น
   - headword ของ entry นี้และรูปใน `forms` ของมัน
   - คำเสริมของชุด **ระดับเดียวกันหรือต่ำกว่า** (ประโยคของคำ B1 ใช้คำเสริม A1, A2, B1 ได้ แต่ใช้คำเสริม B2 ไม่ได้) ไม่ว่าจะอยู่ก่อนหรือหลังในไฟล์
   - ชื่อคนและคำที่อนุญาตเสมอใน `src/lib/content/rules/allowlists.ts` (`ALWAYS_ALLOWED`) เหมือนกฎ `taught-words`
   - เหตุผล: ผู้เรียนเปิดชุดได้ทันทีที่เรียนจบวันนั้น ประโยคของชุดจึงต้องอ่านออกด้วยคำที่สอนถึงวันนั้น (คำที่หลักสูตรสอนหลังวันเปิดชุดไม่ผ่าน เช่น "deep", "fast" ไม่ผ่านในชุด A1; "here", "song" ไม่ผ่านในชุด A2) ชื่อประเทศ/ภาษาที่ยังไม่ได้สอน (Laos, Japanese) ไม่ผ่าน
6. กฎของคลังคำที่ใช้กับทุก entry ใช้กับคำเสริมด้วย: `gloss-no-headword` (คำแปลห้ามมีตัวคำตอบ), `gloss-unique` (ดูข้อ 6a), `vocab-forms` (คุณศัพท์ต้องมี `comparative`/`superlative` หรือ `"gradable": "no"`), `vocab-spelling`, `word-blocklist`, `topics` ต้องมีอย่างน้อย 1 และไม่ซ้ำ, `(word, pos)` ไม่ซ้ำ
6a. **`gloss-unique` ของคำเสริม** (การ์ดไทย→อังกฤษของคำเสริมอยู่ในคิวเดียวกับคำที่สอนแล้ว และด้านหน้าแสดง `th` **ทั้งข้อความรวมวงเล็บ** จึงต้องบอกได้ว่าต้องการคำไหน): คำพ้องความหมายจริงใช้ข้อความหลักเดียวกับคำที่สอนแล้วหรือคำเสริมอื่นได้ **ถ้าคำแปลของคำเสริมมีวงเล็บที่บอกความต่าง** ไม่มี error และไม่มี warning เช่น
   - dad: `พ่อ (คำเรียกแบบเป็นกันเอง)` ข้าง father `พ่อ`
   - movie: `หนัง (คำแบบอเมริกัน)` ข้าง film
   - everybody: `ทุกคน (ลงท้าย -body)` ข้าง everyone `ทุกคน`

   ยังเป็น **error**: ข้อความเหมือนกันทั้งหมดรวมวงเล็บ (`พ่อ` กับ `พ่อ`, หรือ `พ่อ (ผู้ชาย)` กับ `พ่อ (ผู้ชาย)`) และข้อความหลักซ้ำโดยที่ฝั่งคำเสริมไม่มีวงเล็บ (`พ่อ` ข้าง `พ่อ (ผู้ให้กำเนิด)`; ระหว่างคำเสริมสองคำ ทุกคำที่ซ้ำข้อความหลักต้องมีวงเล็บของตัวเอง) ไม่ต้องแต่งคำไทยให้แปลกเพื่อหนีกฎ (`พ่อจ๋า`, `หนังภาพยนตร์`, `ทุก ๆ คน`) คำในคลังบทเรียนยังใช้กฎเดิมทุกอย่าง (ซ้ำเมื่อตัดวงเล็บ = warning)
6b. **คำไวยากรณ์และคำหลายส่วน** (ข้อ C: `the`, `I`, `next to`, `because of`, `have to`) เขียนเป็นคำเสริมได้ คลังที่หลักสูตรใช้ตัดสินว่าคำไหนสอนแล้ว/อนุญาตแล้ว (`ctx.bank`, รายการ `FUNCTION_WORDS`, `A1_WORDS_WITHOUT_ENTRY_YET` และเทสต์ `allowlists.stale`) **ไม่นับคำเสริม** จึงไม่ต้องลบอะไรออกจากรายการเหล่านั้น ในประโยคตัวอย่าง headword และรูปของมันนับตามที่ตัวตัดคำตัด: `cannot` (ตัดเป็น can + not), `T-shirt` (t + shirt) ผ่านเมื่ออยู่ติดกันเป็นคำนั้นเท่านั้น (`can` หรือ `shirt` ลำพังยังต้องสอนแล้ว)
7. คำเสริม **ไม่ต้อง** อยู่ในบทเรียนใด (ไม่นับใน "not yet in any lesson" ของรายงาน สรุปแยกเป็น `bonus decks: N words`) และ **ไม่ถูกตรวจกับตารางการตรวจคำตอบ** (`PARTICIPLES`, `ADJECTIVES`) เพราะไม่มีแบบฝึกใดใช้คำเสริม ถ้าย้ายคำไปสอนในบทเรียนเมื่อไร เทสต์ของตารางนั้นจะบังคับให้เพิ่มเอง

**แถวที่มีหลายชนิดคำ** (`above` preposition, adverb; `arrest` verb, noun): **เขียน entry เดียว** แบบเดียวกับคลังบทเรียน (`v-after` แถว Oxford เป็น prep., conj., adv. แต่ entry มี `pos: "preposition"` ตัวเดียว) `pos` = ชนิดคำแรกที่รายการพิมพ์ (ในไฟล์งานคือช่อง `pos`; ชนิดอื่นอยู่ใน `otherPos`) และ `th` / ตัวอย่าง / `forms` สอนความหมายของ pos นั้น ใส่ความหมายของชนิดอื่นในวงเล็บได้ถ้าสั้น แต่ไม่ต้องทำการ์ดแยก

**ไฟล์งาน (work list):** `pnpm vocab:bonus-todo <missing.json>` (ใน container) อ่านรายการแถว Oxford 3000 ที่คลังยังไม่มี (`pnpm vocab:oxford <list> --missing <missing.json>`, ไม่ commit) แล้วเขียน `todo-a1.json` ... `todo-b2.json` ข้างไฟล์นั้น (หรือ `--out <dir>`) ตัดแถวข้อ A และแถวที่มีในชุดแล้วออก พิมพ์จำนวนต่อระดับ แถวละ 1 entry ที่ต้องเขียน:

```json
{ "word": "address", "pos": "verb", "level": "B2", "id": "v-address-verb",
  "sameHeadwordAs": "v-address", "taughtTh": { "v-address": "ที่อยู่" } }
```

- `word`, `pos`, `level`, `id`: ใช้ตามนั้น (`level` = ไฟล์ที่ต้องใส่, `oxford.level`)
- `otherPos`: ชนิดคำอื่นของแถวเดียวกัน ไม่ต้องทำ entry แยก (ดูข้างบน)
- `variants`: คำอื่นที่พิมพ์ในบรรทัดเดียวกัน (`a, an`) ไม่ต้องทำ entry แยก
- `note`: ความหมายที่รายการระบุ (`river`, `of people`) เขียนความหมายนั้น
- `sameHeadwordAs` + `taughtTh`: ข้อ B: คลังสอน headword นี้แล้วด้วย pos อื่น `th` ใหม่ต้องต่างจาก `taughtTh`
- `sameHeadwordInDecks`: headword นี้มีในชุดหรือแถวก่อนหน้าของไฟล์งานแล้ว (pos อื่น) ใช้ id ตามที่ให้ไว้
- แถวที่ตัดออกและเหตุผล (ข้อ A, ซ้ำ pos เดิม, แถวซ้ำ) สคริปต์พิมพ์ไว้ท้ายผล ไม่อยู่ในไฟล์งาน

**สิ่งที่หน้าจอแสดง** (ให้เขียนช่องเหล่านี้ให้ดีเป็นพิเศษ): `word`, `ipa` ตามสำเนียงที่ผู้เรียนเลือก (`us` / `uk`), `th` ทั้งข้อความ, **ตัวอย่างประโยคแรกเท่านั้น** (`examples[0]` ทั้ง `en` และ `th`) หน้าเรียนและการ์ดทวนใช้ตัวอย่างแรก ตัวอย่างที่สองเป็นตัวเลือก `collocations` และ `forms` ไม่แสดงในหน้าเรียน (`forms` ใช้กับตัวตรวจ)

**แนวเขียน:** คำแปลไทยสั้น ใส่ความหมายหลัก 1–2 ความหมายตามที่ใช้บ่อย แยกด้วยจุลภาค ใส่วงเล็บเพื่อบอกการใช้หรือแยกจากคำที่คล้ายกัน (`หวาดกลัว (ตามด้วย of + สิ่งที่กลัว)`, `รถจักรยาน (คำเต็มของ bike)`) ตัวอย่างประโยคเขียนเอง (ห้ามคัดลอกจากพจนานุกรม) เป็นเรื่องชีวิตประจำวันของคนไทย คำแปลไทยใช้ "ฉัน" และภาษาธรรมชาติ ประโยคตัวอย่างไม่เกิน ~12 คำ

ตัวอย่างที่ผ่านตัวตรวจ (จาก `a1.json`):

```json
{ "id": "v-afraid", "word": "afraid", "pos": "adjective",
  "oxford": { "list": "3000", "level": "A1" },
  "ipa": { "us": "/əˈfreɪd/", "uk": "/əˈfreɪd/" },
  "th": "หวาดกลัว (ตามด้วย of + สิ่งที่กลัว)", "topics": ["feelings"],
  "examples": [{ "en": "My little brother is afraid of big dogs.", "th": "น้องชายของฉันกลัวหมาตัวใหญ่" }],
  "collocations": ["be afraid of"],
  "forms": { "comparative": "more afraid", "superlative": "most afraid" } }
```

ตรวจด้วย `docker compose run --rm --no-deps -T app pnpm content:validate` (หรือ `make validate`) ต้องจบด้วย `content: OK` และ warning มีแค่ 2 ข้อเดิม (`v-home`, `d021-pron-02`)

## Section

```json
{ "skill": "pronunciation" | "listening" | "speaking" | "reading" | "writing",
  "title": { "en": "...", "th": "..." },
  "exercises": [Exercise] }
```

## Exercise types

ทุก exercise ต้องมี `id` ที่ไม่ซ้ำกันทั้ง repo (รูปแบบ `dXXX-<skill>-NN` ในบทเรียน, `cXXX-<skill>-NN` ในแบบทดสอบ), `type` และ `instruction: { th, en? }`

| type | field เพิ่มเติม | ทำอะไร |
|---|---|---|
| `phoneme_intro` | `phoneme`, `ipa`, `tipTh`, `examples[]` | แนะนำเสียงใหม่ |
| `minimal_pair` | `pairs: [{a, b, answer}]` | ฟังแล้วเลือกคำที่ได้ยิน |
| `repeat_after_me` | `text`, `ipa?` | ฟังแล้วพูดตาม (อัดเสียง / ให้คะแนน) |
| `listen_choose` | `audioText`, `question`, `choices[]`, `answer` | ฟังแล้วตอบคำถาม |
| `dictation` | `audioText`, `accept[]?` | ฟังแล้วพิมพ์ตาม |
| `shadowing` | `lines[]` | พูดตามทันทีทีละบรรทัด |
| `speak_answer` | `prompt`, `sampleAnswer`, `keywords[]?`, `checklist?: [{ th, en? }]` (2–10) | ตอบคำถามด้วยเสียง |
| `roleplay` | `scenario`, `aiRole`, `goals[]` (1–6), `turns?: [{ partner: { en, th? }, sample: { en, th }, hint?: { th } }]` (3–5) | บทสนทนาตามบท ไม่ใช้ AI (เล่นได้เมื่อมี `turns`: ผู้เรียนเห็นและฟังประโยคของคู่สนทนาทีละตา ตอบด้วยเสียงแล้วกด "พูดแล้ว" หรือกด "พิมพ์แทน" แล้วพิมพ์ จากนั้นเห็นตัวอย่างคำตอบของตานั้นและประโยคถัดไปของคู่สนทนา จบแล้วติ๊กเป้าหมาย (`goals`) ที่ทำได้และกด "บันทึกผล"; เก็บเป็น attempt เดียวต่อข้อ `score` เป็น `null` เหมือน `speak_answer`: ไม่นับในคะแนนบท ไม่กลับมาในรอบทบทวน) **ข้อที่ไม่มี `turns` ยังเล่นไม่ได้**: ตัวเล่นแสดง "ยังไม่รองรับ" (รอโหมด AI) กฎ: หัวข้อ `roleplay` คู่มือเขียน: [AUTHORING_PHASE3_TYPES.md](AUTHORING_PHASE3_TYPES.md) |
| `read_passage` | `text`, `glossary?`, `questions[]` | อ่านแล้วตอบคำถาม |
| `arrange_words` | `words[]`, `answer`, `accept[]?`, `statementOnly?` | เรียงคำให้เป็นประโยค (`accept` = ประโยคอื่นที่ถูก) |
| `fill_blank` | `text` (ใช้ `___`), `answer[]` | เติมคำ |
| `translate_th_en` | `th`, `accept[]` | แปลไทยเป็นอังกฤษ |
| `free_write` | `prompt`, `minWords`, `rubric?`, `checklist?: [{ th, en? }]` (2–10) | เขียนอิสระ (AI ตรวจ) |
| `vocab_match` | `pairs: [{ vocabId }]` | จับคู่คำกับความหมายไทย |
| `spell_word` | `vocabId` | ฟังเสียงแล้วสะกดคำ (เล่นได้แล้ว: ตรวจอัตโนมัติ 0/1 กับตัวสะกดของคำในคลัง, กลับมาในรอบทบทวนเหมือน `dictation`; เครื่องไม่มีเสียงอังกฤษ = แสดงคำใบ้ ตัวแรก + จำนวนตัวอักษร ไม่ข้าม) กฎ: หัวข้อ `spell-word` คู่มือเขียน: [AUTHORING_PHASE3_TYPES.md](AUTHORING_PHASE3_TYPES.md) |
| `use_in_sentence` | `vocabId`, `prompt`, `samples?: [{ en, th }]` (1–2) | แต่งประโยคด้วยคำที่กำหนด (เล่นได้แล้ว ไม่ใช้ AI: ผู้เรียนเห็นคำ + ความหมายไทย + `prompt` ภาษาไทย พิมพ์ประโยค เครื่องตรวจว่ามีรูปหนึ่งของคำและมีอย่างน้อย 3 คำ แล้วแสดงประโยคตัวอย่าง (`samples`; ไม่มี = ตัวอย่าง 2 ประโยคแรกของคำในคลัง) ให้เทียบ แล้วประเมินตนเอง "เขียนได้ / ยังไม่มั่นใจ"; `score` เป็น `null` เหมือน `speak_answer`: ไม่นับในคะแนนบท ไม่กลับมาในรอบทบทวน) กฎ: หัวข้อ `use-in-sentence` คู่มือเขียน: [AUTHORING_PHASE3_TYPES.md](AUTHORING_PHASE3_TYPES.md) |
| `grammar_note` | `titleTh`, `bodyTh`, `table?`, `examples[]`, `structures[]` | การ์ดอธิบายไวยากรณ์ (แสดงอย่างเดียว ไม่มีคำถาม ไม่มี attempt ไม่มีคะแนน เหมือน `phoneme_intro`); `structures: ["idiom"]` = กล่องสำนวน (ป้าย "สำนวน") |

**ข้อความที่ต้องมีเสียง** (`text`, `audioText`, `lines`, `examples`, รวมถึง `word` และ `examples[].en` ในคลังคำศัพท์ ทั้งเสียง US และ UK) จะถูกสร้างเป็นไฟล์ TTS โดยอัตโนมัติด้วย `pnpm audio:generate`

### กฎเพิ่มจากสัปดาห์ 17 (should, must, have to) และแก้จากรีวิวสัปดาห์ 16
- ประตู `should` (วัน 113), `must` (วัน 114; mustn't), `have-to` (วัน 115; ประโยค have / has / had to + กริยาของ bank) ใน `grammar-not-yet`; `shouldn't` / `mustn't` ขยายเป็น should not / must not โดยตัวแยกคำ
- `modal-base` (error) ครอบคลุม should / must ด้วย ("should to go", "must goes", "shouldn't went", "musts", "shoulds")
- `modal-do-support` (error): can / could / will / would / should / must หลัง do / does / did (อาจมี not หรือประธานคั่น): "I don't must go", "Does he should swim?", "He doesn't can swim"
- `have-to-form` (error): has to กับ I / you / we / they หรือหลัง do / does / did ("Does she has to go?"), have to กับ he / she / it / ชื่อ ("He have to go"), must / should + have to ("must have to") ส่วน "will have to" ถูก ข้ามประโยคที่มีช่องว่าง `___`
- `weak-form-ipa`: ตารางมี will /wəl/ และ must /məst/ และผิดเมื่อคำที่บอกว่าเบา (can, will, must, to) มีรูปหนัก /kæn/ /wɪl/ /mʌst/ /tuː/ อยู่กลางประโยค (ท้ายประโยค "Yes, I can." และ to หน้าสระ = /tu/ ถูก)
- `cast-fixed-facts`: ตาราง never (แดนไม่ทำอาหาร ลีโอไม่กินผัก แนนไม่กินเนื้อ) และอายุ (Ray 70, Mali 60, Nan 40, Rose 30, Dan 32, Leo 9) ตัดป้ายผู้พูด `Name:` (ใช้ชื่อผู้พูดแทน I), ข้ามชื่อที่ตามด้วย 's, ไม่นับ want to + กริยา และ "the cook" เป็นคำนาม; อายุต้องมีเครื่องหมายจบอนุประโยคหลังตัวเลข
- `superlative-group` (warning): "the <superlative> of the class / family / world / town" ควรเป็น in, "in the three / two" ควรเป็น of; `missing-the-superlative` ข้าม possessive ที่เป็นคำนาม ("my mother's best friend")

### กฎเพิ่มจากรีวิวสัปดาห์ 17
- `prohibition-accepts` (warning, ตั้งแต่วัน 114): `translate_th_en` ที่ไทยขึ้นต้นด้วย ห้าม ต้องรับรูปคำสั่ง "Don't ..." หรือ "Do not ..." ด้วย (ป้ายห้ามส่วนใหญ่เขียนแบบนั้น)
- `blank-choices` (warning): `fill_blank` ที่คำใบ้ไทยตรงกับหลายคำอังกฤษในตาราง `HINT_MAPPINGS` (ห้าม = mustn't / can't / don't, ต้อง = must / have to, จะ = will / going to) ต้องเขียนคำอังกฤษในคำสั่ง ("เติมคำด้วย must หรือ mustn't (ต้อง; ห้าม)") เว้นแต่บริบทเหลือคำตอบเดียว ("She ___ to iron") คู่ ขอ ... สุภาพ = can / could อยู่ในกฎ `request-fill-blank`
- `cast-fixed-facts`: ตารางเส้นทาง `FIXED_ROUTES` (ลีโอเดินไปโรงเรียน, โรสนั่งรถเมล์ไปโรงเรียน, แนนนั่งรถไฟไปโรงเรียน, แดนขับรถไปทำงานและไปโรงพยาบาล) อ่านเฉพาะกาลปัจจุบัน (วัน 81 มีวันที่รถติด "Leo rode his bike to school" เป็นข้อยกเว้นครั้งเดียวในอดีต); ป้ายผู้พูด `Name:` นับเฉพาะต้นบรรทัดหรือหลังจบประโยค ไม่นับหลัง to / says
- `weak-form-ipa`: เทียบคำในประโยคกับตำแหน่งของเสียง ถ้าเสียงหนัก /tuː/ เป็นของ too / two ไม่ใช่ to จะไม่ผิด
- `vocab-spelling`: `usSpelling` / `ukSpelling` ต้องเป็นคู่ในตารางสะกด ถ้าเป็นคนละคำ (rubbish / trash) ห้ามเก็บเป็นการสะกด (v-rubbish เคยมี usSpelling "trash" ซึ่งไม่ถูกพับในการตรวจคำตอบ)
- ประตู `have-to-past-future` (warning, วัน 130 เป็นวันสมมุติ ยังไม่อยู่ในแผน): "had to" และ "will have to" + กริยา แยกออกจาก `have-to` วัน 115; ตั้งใจสอนในสัปดาห์ 19 (ทบทวนกาลทั้งหมด วัน 130)

### กฎเพิ่มจากสัปดาห์ 18 (there is, some / any, much / many) และ countability
- **`countability` ในรายการคำศัพท์** (เฉพาะคำนาม, ไม่บังคับ): `"countable"` | `"uncountable"` (rice, advice, furniture: ไม่มี a / an ไม่มี s ใช้ much ไม่ใช่ many) | `"both"` (coffee, fish, time: ตรวจแบบไม่เข้มงวด) คำนามที่ไม่ระบุไม่ถูกตัดสินว่านับไม่ได้ ตอนนี้ระบุแล้วสำหรับคำนามนับไม่ได้ที่สอนมาแล้วและคำของสัปดาห์ 18 (`src/lib/content/schema.ts`, test-support)
- กฎใน `countability.ts` (อ่านข้อความผู้เรียนทุกที่และคำตอบสำรอง ยกเว้นการ์ด): `many-uncountable` (error: many money, How many water), `much-plural` (error: much eggs), `much-positive` (warning: "I have much money" ในประโยคบอกเล่าเฉยๆ ให้ใช้ a lot of; too much / so much / very much / คำถาม / ปฏิเสธไม่เตือน), `a-uncountable` (error: a rice, an advice, a big furniture; ไม่เตือน a rice bowl และคำ "both"), `uncountable-plural` (error: advices, homeworks, luggages, furnitures), `there-agreement` (error: There is two chairs, There are a table, There are some rice; นามวลีแรกตัดสิน จึงยอม There is a table and two chairs และ There are a lot of eggs), `some-any-use` (warning: some ในปฏิเสธ, any ในบอกเล่าเฉยๆ; ประโยคที่ขึ้นต้นด้วย is / are / do ... ถือเป็นคำถามแม้ไม่มี ? เพราะคำตอบสำรองไม่มีเครื่องหมาย)
- ประตู `there` (วัน 120), `any` (วัน 121), `much + นาม` (วัน 122; "How much is it?", too much, very much ไม่ถูกตรวจ)
- ตัวตรวจสี `color-scan.ts`: คำนำหน้า fill- / stroke- / from- / via- / to- ถูกอ่านเป็น class เฉพาะในไฟล์ที่มี className / class= / cn( / clsx( / cva( หรือเมื่อเป็นสีพาเล็ตต์จริง (to-red-500, fill-slate-700, from-white) หรือค่าสีใน [ ] รหัสกฎอย่าง `to-infinitive`, `fill-blank-hint` จึงตั้งได้โดยไม่ถูกสแกนสีจับ (ยังไม่เปลี่ยนชื่อกลับ)
- `have-policy-accepts` (warning): ในสัปดาห์เดียวกัน ถ้าคำแปล มี (ที่คำตอบเป็น there is / there are) ข้อใดรับรูป have / has เป็นคำตอบสำรอง ("The room has a table") ข้อปฏิเสธ (ไม่มี) และข้อคำถาม (ไหม, กี่) ของสัปดาห์นั้นต้องรับรูปคู่ขนานด้วย ("We don't have any butter", "Do we have any oil")
- แก้ผลบวกลวงของ `countability` จากรีวิวสัปดาห์ 18: `uncountable-plural` ไม่ตีว่า It rains / Mali waters เป็นพหูพจน์ (หลัง it / he / she / ชื่อ), `a-uncountable` ยอม a little + นามนับไม่ได้, `there-agreement` ยอม one hundred / one or two

- ข้อเท็จจริงของตัวละครและโลกทั้งหมด (ตรวจด้วยเครื่องและยังไม่ตรวจ) อยู่ที่ [`docs/CAST.md`](./CAST.md) อ่านก่อนเขียนบทใหม่

### กฎเพิ่มจากสัปดาห์ 19 (would like, had to / will have to)
- ประตู `would-like` (วัน 127): would, wouldn't และ I'd / you'd / he'd / she'd / we'd / they'd (ตัวแยกคำขยาย pronoun + 'd เป็น would; ชื่อ + 'd ไม่ขยาย ให้เขียน Leo would เต็ม) ประตู `have-to-past-future` เป็นของจริงตั้งแต่วัน 130 (error ไม่ใช่ warning)
- `modal-base` ครอบคลุม would ("would goes", "would to go"); `would-like-form` (error): would likes / would liked, would to like, would like + กริยาเปล่า (would like go) หรือ -ing ท้ายประโยค (would like swimming), I'd like go; "Do you would like" จับโดย `modal-do-support`
- `have-to-form`: ยอมรับ "What will Nan have to do?" (ชื่อหลัง will); `uncountable-plural` จับ "Leo's homeworks" (ตรวจ 's ในข้อความดิบ)
- `domestic-flight` (warning): ข้อความที่มีเที่ยวบิน/เครื่องบิน/สนามบิน และสถานที่ไทย (Bangkok, Chiang Mai, Phuket) แต่พูดถึงพาสปอร์ตที่ต้องใช้/ลืม/ทำหาย/แสดง หรือวีซ่า จะถูกเตือน (เที่ยวบินในประเทศใช้บัตรประชาชน) ไม่เตือนเมื่อมี England / abroad / in Thailand ในข้อความเดียวกัน; `would-like-form` จับ would like + -ing ก่อนคำที่ไม่ใช่คำนามของ bank

### กฎเพิ่มจากสัปดาห์ 20 (คำถาม)
- ประตู `which`, `whose` (วัน 135); who / what / where / when / why / how และ how often / long / far / old เป็นคำเก่า ไม่มีประตู
- `question-word-order` (error): ประโยคที่ขึ้นต้นด้วยคำถาม (what, where, when, why, how, which, whose, who) แล้วมีประธาน (สรรพนามหรือชื่อ) ก่อนตัวช่วย do / does / did / be / modal: "Where you live?", "What you are doing?", "Why you didn't come?", "How long you stay?" ไม่อ่านคำถามย่อย (I know where you live) เพราะไม่ขึ้นต้นด้วยคำถาม; ข้ามช่องว่าง `___`; ถ้าเป็นคำตอบสำรองที่ไม่มี ? ก็อ่านเป็นคำถาม
- `subject-question` (error): who / what / which + do / does / did + กริยาเปล่าโดยไม่มีประธานคั่น: "Who does live in Bangkok?", "What did happen?"
- `domestic-flight` อ่านประโยคพาสปอร์ตทุกประโยคข้างเที่ยวบินไปเชียงใหม่ (ไม่ต้องมี need / forgot)
- `v-trouble` ใช้ตัวอย่างใหม่; ชื่อและวัตถุประสงค์ของบทเรียน 4 บทในอดีตที่ใช้ which แบบประโยคสัมพันธ์ถูกปรับถ้อยคำ (d57, d62, d92, d106)

### กฎเพิ่มจากรีวิวสัปดาห์ 20
- `strict-spelling` (warning): ข้อที่ตั้ง `strict: true` และเฉลยมีคำในตารางสะกด UK/US (kilometre, colour, centre) ต้องใส่การสะกดอีกแบบใน `accept` หรือเอา strict ออก (strict ปิดการพับสะกด ผู้เรียนที่พิมพ์ kilometers จะผิด)
- `possessive-pair-accept` (warning): คำแปลที่ไทยมี นี้ และเฉลยเป็น "The X is mine / yours / ours / theirs / hers" ต้องรับ "This is my / your / our / their / her X" ด้วย
- `question-word-order` ข้าม "What about / How about ... ?" และนามวลีหลังคำบุพบท ("Which part of the word is stronger?") และจับประธานที่เป็นนามวลี ("Where the market is?", "What time the bus leaves?")
- `cast-props` อ่านเพิ่ม "The red bag is mine" (ผู้พูดหรือป้าย Name:) และ "The red bag is Ann's" **ตรวจไม่ได้:** ความเป็นเจ้าของที่อยู่คนละประโยค ("And the blue bag? ... It is Rose's") ซึ่งเป็นเหตุที่กระเป๋าของโรสเป็นทั้งสีน้ำเงินและสีเขียวในวัน 135 ผ่านมาได้ ต้องใช้กฎที่อ่านฉาก (รายการติดตามใน FINDINGS สัปดาห์ 18)

### กฎเพิ่มจากสัปดาห์ 21 (คำบุพบทบอกที่ตั้ง)
- `place-prepositions` (error): "in front the bank" / "in front from" (ต้อง in front of), "next the bank" (ต้อง next to), "is opposite of the bank" (ไม่มี of; "the opposite of big" เป็นคำนามและผ่าน), "near of", "behind of", "between of", "over of", "near from"; "across the street from", "across from", "far from", "next door", "next week" ผ่าน; ข้ามประโยคที่มี `___`
- ประตูคำ `next to`, front, across, over (วัน 141) และ along, through, into, down, straight (วัน 142); คำเก่า (near, behind, between, opposite, turn left at) ไม่ถูกตรวจ; วัตถุประสงค์ของวัน 17 ที่ใช้ "into" แบบอื่นถูกปรับถ้อยคำ

### สัปดาห์ปิดเฟส 2 (วัน 148-150, สัปดาห์ที่ 22 มี 3 วัน)
- วัน 148-150 สอนคำใหม่ได้ในวัน `review` / `challenge` (วันอื่นเป็น error); วัน 151-154 อยู่สัปดาห์ปฏิทินเดียวกับ 148-150 แต่เป็นเฟส 3 `week-recycle` จึงแยกกลุ่มที่สิ้นสุดเฟส (วัน 150 และ 270) และกลุ่มที่มีแต่วัน review / challenge ต้องให้คำที่สอนในวันหนึ่งกลับมาในวันหลังของกลุ่ม (นอก vocab_match)
- `phase-review-coverage` (warning): วันทบทวนปิดเฟส (148-149) ต้องใช้รูปของทุกโครงไวยากรณ์ของเฟสที่ตรวจได้ (มีรูปในตารางประตู) อย่างน้อยหนึ่งครั้ง; `suddenly-tense` (warning): suddenly + present simple; `bed-gloss` (warning): double = เตียงใหญ่ และ twin = เตียงคู่; `week-recycle` แยกกลุ่มที่วัน 150 และ 270 เท่านั้น (วัน 60 อยู่กลางสัปดาห์ 9)

### สัปดาห์ 22b–23 (วัน 151–161, เฟส 3) และกฎใหม่
- **ไฟล์คำศัพท์:** คำใหม่ระดับ A2 อยู่ใน `content/vocab/oxford-3000/a2.json` (ชื่อไฟล์ต้องตรงกับ `oxford.level`); บทเรียนเฟส 3 ใช้ `phase: 3`, `cefr: "A2"`; `week = ceil(day / 7)` (วัน 151–154 = สัปดาห์ 22, 155–161 = 23); `week-recycle` แบ่งกลุ่ม 151–154 และ 155–161 (วัน 154 และ 160–161 เป็นวันทบทวน / ภารกิจ)
- **ประตูไวยากรณ์ (`grammar-not-yet.ts`):** `present-perfect` (151: have / has + ช่อง 3 รวม been), `past-participle` (152), `present-perfect-question` (155), `just-already-yet` (156), `been-gone` (157) และ `PARTICIPLE_DAYS` (ช่อง 3 ที่ต่างจากอดีต: been 151, seen / done / eaten / flown 152, taken / written / given 153, ridden 155, gone 157; driven / spoken / worn 162 และ swum / sung / drunk / drawn / forgotten 169 เป็นที่พักสำหรับสัปดาห์ 24–25 ยังไม่ปลดล็อกในสัปดาห์ 22b–23 เพราะไม่มีวันใดฝึก); ช่อง 3 ที่เหมือนอดีต (bought, made, had, won) ถูกกั้นด้วยโครงสร้าง have + ช่อง 3 เท่านั้น
- **`present-perfect-form` (`present-perfect-form.ts`):** `present-perfect-time` (error: yesterday / last week / in 2020 / ago / When have), `present-perfect-form` (error: have went / saw / ate, I has / She have, ever ในประโยคบอกเล่า ยกเว้นหลัง superlative, never + not, yet ในประโยคบอกเล่า, Did you ever เป็นแบบจำลอง; Did you ever เป็นคำตอบเสริมได้), `been-gone-person` (warning: I / we have gone to)
- **การตรวจคำตอบ:** `'s` ก่อน gone / seen / eaten / written / taken / given / driven / ridden / spoken / swum / sung / drawn / forgotten / won / flown / brought / bought / spent / had แปลงเป็น has ได้ (He's gone = He has gone) ชื่อคน + 's + (คำเหล่านี้หรือ been) แปลงเป็น has ด้วย (Leo's won = Leo has won) ส่วน He's done / She's visited / He's never been ยังต้องใส่ทั้งสองรูปใน accept; `tenseless-past-prompt` ไม่เตือนเมื่อคำตอบแบบจำลองเป็น present perfect
- **`extra-accept-words` (warning):** คำที่ยังไม่ได้สอนใน accept เสริม (translate_th_en accept[1..], arrange_words / dictation accept) allowlist แยกตามแบบฝึกและคำ: `EXTRA_ACCEPT_ALLOWED["<exercise id>:<word>"] = เหตุผล` ใน `allowlists.ts` (เนื้อหาเดิมมี 21 รายการ ทุกบทของสัปดาห์ 22b–23 ไม่มี)
- **`structure-not-yet` (warning, `structure-not-yet.ts`):** ตัวตรวจแคบ ๆ ของโครงสร้างที่ยังไม่สอน (past continuous 176, there was / will be 271, passive + by 225, if / unless 190, relative clause 239, reported speech 271, too / enough 164, used to 177, could อดีต 211, would นอก would like 204, might / may / shall 260, enjoy / stop / finish + -ing 183, adverb manner 170, as ... as 220, present continuous อนาคต 198, past perfect 271, 's / 've + ช่อง 3 ก่อนวัน 151, have got 271, phrasal verb 253, question tag 271, It is + adj + to 271) วัน 271 = ที่พักสำหรับเฟส 4; ที่ตรวจไม่ได้ถูกโดยไม่มีผลบวกลวงมาก (verb + to / ไม่มี to, so / such, noun clause, relative แบบไม่มีคำเชื่อม, passive ไม่มี by) ปล่อยให้ผู้ตรวจอ่านเอง
- **กฎเพิ่มจากรีวิว PR #88:** `participle-practice` (warning: ช่อง 3 ใน `PARTICIPLE_DAYS` ที่มีบทของวันนั้นต้องใช้ ≥ 3 ครั้งในสัปดาห์และมี ≥ 1 แบบฝึกที่ผู้เรียนเขียนเอง; วันที่ไม่มีบท (ที่พัก) ไม่ถูกตรวจ) `card-pair-mismatch` ตรวจเพิ่มว่า ✓ ไม่เพิ่ม / ตัด negation (never / not / n't / no) จาก ✗ (error) `cast-fixed-facts` ตาราง never เพิ่ม "Dan going abroad" (ถอดเมื่อมีบทที่แดนไปต่างประเทศจริง) `structure-not-yet` passive ตรวจ has / have been + ช่อง 3 และ is / was made / built / written / sold / grown ที่ไม่มี by โดยไม่ตรวจคำคุณศัพท์ (married, lost, tired, closed, born ...) และ `finished-time-reply` (warning: ตอบคำถามอดีตที่มีเวลาที่จบแล้วด้วย present perfect)

### สัปดาห์ 24–25 (วัน 162–175) และกฎใหม่
- **คำศัพท์:** `forms.adverb` บนรายการคำคุณศัพท์ (quick → quickly, easy → easily, good → well, fast → fast, hard → hard; "hardly" ไม่ใช่ adverb ของ hard) ใช้สร้างประตู `adverbs-manner` (วัน 170) อัตโนมัติ ยกเว้น politely / clearly (`LEXICAL_ADVERBS`) `for`, `since`, `too` เป็นรายการจริง (วัน 162, 162, 164); `too` ออกจาก `A1_WORDS_WITHOUT_ENTRY_YET` และอยู่ใน `USED_BEFORE_TAUGHT` (too: 159) รายการ `ADJECTIVES` ในการตรวจคำตอบเพิ่มคำคุณศัพท์ใหม่
- **ประตู:** `for-since` 162, `pp-vs-past-1` 163, `too-enough` 164 ("too + adjective" และ "adjective + enough"; too much / too many ยังเป็นของเก่าและไม่ถูกกั้น), `pp-vs-past-2` 169, `adverbs-manner` 170; `PARTICIPLE_DAYS` ใหม่: driven / spoken / worn 162, forgotten 169, drunk 170, sung / drawn 171, swum 172; ตัวตรวจ `structure-not-yet` ของ too / enough และ manner adverb ถูกแทนด้วยประตูจริง
- **ข้อผิดพลาด (error):** `for-since-form` (since two years, for 2019, I live here since ..., How long do you live ...?), `manner-adverb-form` (He drives careful, goodly / fastly, works hardly, more fast; "sings good" เป็นคำตอบเสริมเท่านั้น), `too-enough-form` (too much expensive, enough big, too big enough) การตรวจคำตอบไม่แปลง adjective เป็น adverb เด็ดขาด
- **`present-perfect-time`** ดูเฉพาะอนุประโยคที่มี have / has ("graduated two years ago and he has worked there since November" ผ่าน)
- **กฎเพิ่มจากรีวิว PR #89 (warning):** `duration-facts` (ตาราง `DURATION_FACTS`: แดน 8 ปี, โรส 6, แนน 12, มาลี 30, ลีโอ 3, เรย์เกษียณ 10 ปีที่แล้ว, แดนกับโรสแต่งงาน 10 ปีที่แล้ว), `in-this-period` ("in this decade" + present perfect → "This decade ..."), `bare-quote-command` ("The referee says stop" → กริยาคำสั่ง; ตัวตรวจใน `structure-not-yet`); `thai-names.real.test.ts` วัดสองคอร์ปัส: วัน 1–150 ≥ 0.6 และวัน > 150 ≥ 0.5 (ตอนนี้ 0.685) พร้อมพิมพ์คำข้างเคียงที่พลาดบ่อยเมื่อไม่ผ่าน

### สัปดาห์ 26–27 (วัน 176–189) และกฎใหม่
- **ประตู:** `past-continuous` 176 (was / were + กริยา-ing; กริยา -ing จากคลัง), `used-to` 177, `gerund-infinitive` 183 (กริยาที่ `forms.pattern = "ing"` ตามด้วย -ing), `few-little` 184 ("a little" + นามนับไม่ได้; "a little shy" เก่ากว่าและไม่ถูกกั้น), `so-because` 185 ("because of"); ตัวตรวจ `structure-not-yet` ของ past-continuous / used-to / verb-ing ถูกแทนด้วยประตูจริงแล้ว
- **`forms.pattern`** (ing / to / both) บนรายการกริยาคือตารางแบบกริยาที่เดียว (marker ไม่ใช่รูปคำ `lexicon.ts` ข้ามคีย์นี้เหมือน `gradable`) ขับทั้งประตู `verb + -ing` และกฎ `gerund-infinitive-form`
- **กฎ (`pattern-forms.ts`):** `past-continuous-form` (I were cooking, they was), `used-to-form` (I use to, didn't used to เป็นคำตอบเสริมเท่านั้น, used to + -ing, used to + จำนวนครั้ง, be used to), `gerund-infinitive-form` (enjoy to swim, want swimming error; stop to + กริยา warning), `few-little-form` (a few money, a little friends error; few / little เปล่า ๆ warning), `because-so-form` (Because ..., so ..., because of + ประโยค); `stative-continuous` อ่าน was / were ด้วย; `question-word-order` ไม่ตีว่า "When the phone rang I was cooking" เป็นคำถาม
- **แก้และเพิ่มจากรีวิว PR #91 (2026-11-30):** `used-to-form` ไม่จับ "used to swim twice a week" (จำนวนครั้ง + a / an / every / per = ความถี่ของนิสัย; "used to go there twice" ยังเป็น error) และไม่จับ "What do you use to clean it?" (what / which + do / does + ประธาน + use to); `gerund-infinitive-form` จับ "suggest me / you / him / her / us / them + to" (error) และไม่จับ "keep to the left" (to + นามวลี); `question-word-order` อ่าน "When Tom found a magic box he was walking" เป็นประโยคบอกเล่า (ประธานตัวหลังอยู่หน้ากริยาช่วยหรือกริยา)
- **กฎใหม่จากรีวิว PR #91:**
  - `phoneme-intro-examples` (error): คำใน `examples` ของ `phoneme_intro` ที่มีในคลังต้องมีเสียงที่ `ipa` ของข้อนั้นระบุ (IPA แบบ US หรือ UK) ตรวจเฉพาะเมื่อ `ipa` เป็นหน่วยเสียงเดี่ยว ("/dʒ/", "/θ/ /ð/"); `ipa` ที่เป็นทั้งคำ รูปเสียงเบา พยัญชนะควบ หรือเครื่องหมายเน้น ("/wəz/", "/ɪŋ/", "/st/", "/ˈ/") ถูกข้าม และคำที่ `tipTh` เอ่ยถึงเอง (คำเปรียบต่าง เช่น just กับ yet) ถูกข้าม วิธีแก้: เปลี่ยนเป็นคำที่สอนแล้วและมีเสียงนั้น หรือเขียนคำเปรียบต่างไว้ใน `tipTh`
  - `note-example-accept` (error): ตัวอย่างในการ์ด `grammar_note` ที่ `th` ตรงกับ `th` ของข้อ `translate_th_en` ในสัปดาห์เดียวกันทุกตัวอักษร ประโยค `en` ของการ์ดต้องอยู่ใน `accept` ของข้อนั้น (เทียบหลัง normalise แบบเดียวกับตัวตรวจคำตอบ; ข้อ `strict` ไม่พับรูปย่อ) รายการ `NOTE_EXAMPLE_ACCEPT_PENDING` (ตอนนี้ว่าง) คือข้อของบทที่ merge ไปก่อนมีกฎ รายงานเป็น warning จนกว่าจะแก้ ห้ามเพิ่มรายการใหม่
  - `review-dictation` (warning): วันทบทวน/วันท้าทายหลังวัน 150 ที่ไม่มี `dictation` เลย (`spell_word` แทนไม่ได้)
  - `a-few-thai` (warning): ข้อความไทยที่มี "ไม่กี่" คู่กับภาษาอังกฤษที่มี "a few" (คู่ `{ en, th }` ทุกที่ในบท, โจทย์ `translate_th_en` กับ `accept`, ตัวอย่างในคลังคำ) ให้เขียน "สองสาม"; ไม่อ่านความหมายของคำในคลัง (รายการ few อธิบายสองความหมายไว้เอง)
- **รอบนี้ thai-names:** พื้นของวัน > 150 เป็น 0.6 และจับการลดลงจริง (0.584) จึงเพิ่มคำข้างเคียงแล้วได้ 0.690
- **`spell_word` ในบท:** วัน 176–189 ใช้วันละ 1–2 ข้อ (เสียงตามซ้ำข้อที่สองถูกถอดเพื่อไม่เกิน 16); `spell_word` ไม่นับในกฎ `word-exposure` เพราะ `learnerEnglish` ของมันว่าง

### สัปดาห์ 28–29 (วัน 190–203) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `zero-conditional` 190 (คีย์ "if + clause": if ที่เปิดเงื่อนไข; say / ask / know / tell + if ไม่นับ), `time-clauses` 191 (when + ประธาน + ปัจจุบัน ในประโยคที่มี will / 'll / going to และ before / after + ประธาน + กริยาผัน), `first-conditional` 197 (if + will / won't / 'll ในประโยคเดียวกัน และ unless ทุกที่), `present-continuous-future` 198 (am / is / are + กริยา-ing ของคลัง + คำบอกเวลาอนาคต `FUTURE_MARK` และไม่มี going to) **ไม่กั้นเพราะเก่ากว่า:** when + ปัจจุบันแบบความจริงทั่วไป (วัน 114, 183), when + อดีต, before / after + นาม (วัน 46) ตัวตรวจ `conditional-if` และ `present-continuous-future` ของ `structure-not-yet` (warning) ถูกแทนด้วยประตูนี้แล้ว
- **`conditional-form` (error, `conditional-form.ts`):** will / won't / 'll ทันทีหลัง if / unless / when / before / after / until / as soon as + ประธาน ("If it will rain", "when I will arrive") และคำปฏิเสธในอนุประโยค unless ("unless it does not rain") ไม่อ่านการ์ด **ไม่ใช่ error:** คำถามอ้อม ("I don't know when he will arrive", "Ask Leo if he will play"), "When will you arrive?", และ will ในประโยคหลักของความจริงทั่วไป ("If you heat ice, it will melt")
- **`clause-order-accept` (error):** คำตอบที่พิมพ์/เรียง (`translate_th_en.accept`, `arrange_words.answer` + `accept`) ที่มีอนุประโยค if / unless / when / while หรือ before / after + อนุประโยค หนึ่งตัว ต้องรับทั้งสองลำดับ ("I will stay home if it rains" และ "If it rains, I will stay home") ตัวตรวจคำตอบไม่สลับอนุประโยคให้ รูปสลับที่สลับชื่อกับสรรพนามก็นับ ("When Leo fell, he was riding ...") ไม่ตรวจ: ประโยคที่มี so / because / but, คำถามอ้อม, และรูปขึ้นต้นด้วยตัวเชื่อมที่ไม่มีจุลภาค (ไม่รู้จุดแบ่ง จึงตรวจจากคู่ของมันแทน) **ให้เขียนจุลภาคในรูปที่ขึ้นต้นด้วยตัวเชื่อมเสมอ** (`question-word-order` อ่าน "When ..., ..." ที่มีจุลภาคเป็นประโยคบอกเล่า) **ไม่ขอภาษาที่ผิดหรือไม่เป็นธรรมชาติ:** (1) one / this one / that one / this หรือ that ท้ายประโยค ในอนุประโยคที่จะย้ายไปข้างหน้าซึ่งชี้ไปข้างหน้าถึงนามในอนุประโยคหลัก ไม่ถูกขอ ตัวตรวจขอรูปที่ย้ายนามไปข้างหน้าและใช้ it ในอนุประโยคหลักแทน ("I'd ride a horse to school if I had one" → "If I had a horse, I would ride it to school" ไม่ใช่ "If I had one, I would ride a horse ..." ซึ่งรับไว้ก็ไม่นับ) ส่วน it ยังเสนอรูปสลับตรงๆ ก่อน ("If it breaks, I will fix my bike") เพราะ it อาจหมายถึงสิ่งอื่น ("I will call a doctor if it hurts") รูปนามก่อน ("If my bike breaks, I will fix it") ก็นับ; this / that ในประโยคย่อยที่รายงาน ("if Leo says that is OK") ไม่ใช่สรรพนามแทนนาม สรรพนามคน (he / she / they) ยังสลับแบบเดิม (ไม่รู้เพศ และ "When he fell, Leo was ..." ถูกไวยากรณ์); (2) คำบอกเวลา/สถานที่ที่นำประโยค (เมื่อตามด้วยประธานหรือตัวเชื่อม ไม่ใช่เมื่อเป็นประธานเอง: "This morning was cold when I woke up" สลับตรงๆ) (Last night, Yesterday, Tomorrow, On Monday, At night, In the morning, Every day, Then, First ...) อยู่หน้าประโยคเสมอ ("Last night the old boat had sunk before the officers arrived" ↔ "Last night, before the officers arrived, the old boat had sunk") รูปที่ย้ายไปท้ายอนุประโยคแรก ("Before the officers arrived last night, the old boat had sunk") รับได้แต่ไม่ถูกเสนอ และไม่มีการขอให้ย้ายไปท้ายประโยค
- **`unless-if-not-accept` (error):** ข้อแปลที่รับ unless ต้องรับ if ... not ด้วย; **`future-forms-accept` (error, `future-arrangement.ts`):** ข้อแปลที่รับ present continuous + คำบอกเวลาอนาคต ต้องรับ going to ด้วย; **`pc-future-time` (warning):** โจทย์ไทยมี จะ แต่คำตอบต้นแบบเป็น present continuous ที่ไม่มีคำบอกเวลาอนาคต
- **กฎจากรีวิว PR #95:** `zero-when-accept` (error, `conditional-form.ts`): ข้อแปลที่โจทย์ไทยเป็น ถ้า ... ก็ ... และคำตอบต้นแบบเป็น If + ปัจจุบัน, ปัจจุบัน (ไม่มี will / going to) ต้องรับ When ทั้งรูปขึ้นต้นและรูปตามหลัง; `use-in-sentence-prompt` (warning, `use-in-sentence.ts`): โจทย์ที่เขียนว่า "ขึ้นต้นด้วย If" / "ขึ้นต้นด้วย If หรือ When" แต่ `samples` บางประโยคขึ้นต้นด้วยคำอื่น; `uncountable-plural` ไม่ติดคำตอบคำเดียวของ `fill_blank` ที่เป็นรูป -s ของกริยาในคลัง (rains เมื่อมี `v-rain-verb`); `forms.adjective` ใช้จดคำคุณศัพท์ที่มาจากนาม (stress → stressed) ให้นับเป็นรูปของคำนั้น
- **`use_in_sentence` กับ `word-exposure`:** `samples[].en` นับเป็นการเจอคำ (ชนิดแบบฝึก `use_in_sentence`) ส่วน `prompt` เป็นข้อความสองภาษาและไม่นับ; `clause-order-accept` ยอมรูปสลับที่ย้ายนามกับสรรพนาม ("Ice melts if you heat it" / "If you heat ice, it melts"); `present-perfect-form` ไม่อ่านชื่อตัวละครเป็นรูปอดีต (Rose / rose)
- **รันกับวัน 1–189 และแบบทดสอบ:** ประตูพบ 2 ครั้ง เป็นผลบวกลวงในวัตถุประสงค์ของบท (d011 "Say if you are ...", d108 "Use ... will and going to when you talk ...") แก้ที่กฎ; `clause-order-accept` พบ 8 ครั้งใน 4 ข้อ (d114-write-04, d176-write-05, d181-write-03, d182-write-03) เป็นของจริง เพิ่มคำตอบแล้ว; กฎอื่น 0 ครั้ง


### สัปดาห์ 30–31 (วัน 204–217) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `second-conditional` 204 (would / wouldn't / 'd + กริยาที่ไม่ใช่ like / love), `if-i-were` 205 (if + I / he / she / it + were), `but` 206 (ตั้งแต่ 2026-12-01 เป็น id ของการ์ด ", but" เท่านั้น ไม่มีประตูรูปคำ: คำ but เป็นรายการคำที่สอนวัน 40 กฎ `taught-words` กั้นให้ทั้งในบทเรียนและแบบทดสอบ; ตัวเลือก `lessonsOnly` ถูกลบแล้ว), `could-able` 211 (could / couldn't หลังประธาน ที่ไม่ใช่คำขอ และ was / were able to), `ed-ing-adjectives` 212 (เป็น id ของการ์ดเท่านั้น คำคุณศัพท์เป็นรายการคำ กฎ `taught-words` กั้นให้)
- **กฎรูปผิด (`unreal-form.ts`):** `second-conditional-form` (error: would หลัง if + ประธาน; ไม่นับ if you would like และคำถามอ้อม), `if-i-were-form` (warning: "If I was you"), `could-able-form` (error: could to + กริยา, able ที่ไม่มี to), `could-single-achievement` (warning: could บอกเล่ากับ yesterday / last night / this morning / finally / in the end / at last; ไม่นับ couldn't และ could see / hear / feel ...), `ed-ing-feeling` (warning: I / we + be / feel + -ing, ใครก็ตาม + feel + -ing, สิ่งของ + be + -ed; ยกเว้นด้วย `ED_ING_FEELING_ALLOWED`)
- **กฎจากรีวิว PR #98 (`sense-and-style.ts`):** `pos-sense` (warning: คำที่คลังมีเฉพาะกริยา ใช้เป็นนามหลัง a / an / the / my / your / his / our / their หรือหลังคำคุณศัพท์หนึ่งคำ หรือเป็นนามประสมท้ายวลี; ยกเว้น `NOUN_USE_OK`: walk, promise, work, hurt, pass, drink), `but-comma` (warning: but + ประธาน + กริยา ที่ไม่มีจุลภาคนำ ในตัวอย่างและฝั่ง ✓ ของการ์ด และใน `accept[0]` ของข้อแปล), `reported-speech-not-yet` (error ก่อนวัน 271: says / said (that) + ประธาน + could / would / was / were / had; คำพูดตรงหลัง : หรือเครื่องหมายคำพูดไม่นับ), `thai-synonym-accept` (warning: ตาราง `THAI_SYNONYMS`; กลัว → afraid / scared / frightened ต้องรับทุกคำที่สอนแล้วเมื่อรับคำใดคำหนึ่ง; น่ากลัว / น่าหวาดกลัว ไม่นับ) `past-continuous-form` ไม่อ่าน king / interesting / boring หลัง were เป็นกริยา -ing
- **`but` เป็นรายการคำ (สอนวัน 40 ตั้งแต่ 2026-12-01; เดิมวัน 206):** ออกจาก `FUNCTION_WORDS`; ไม่มี `USED_BEFORE_TAUGHT.but` แล้ว (เดิม 180); `untaughtUses` อ่านแบบทดสอบด้วย และเทสต์ `allowlists.stale.test.ts` บังคับว่า `v-but` สอนก่อนวัน 60 และไม่มีที่ใดใช้ but ก่อนวันสอน; วัน 206 คงการ์ด `structures: ["but"]` (เชื่อมสองประโยคด้วย ", but")
- **แก้กฎเดิม:** `tenseless-past-prompt` ข้ามคำตอบต้นแบบแบบ if + past, would และนับ ตอนเด็ก / ขวบ เป็นคำบอกอดีต; `clause-order-accept` อ่าน 'd / 'll เป็น would / will ทั้งสองฝั่ง; `zero-when-accept` ข้ามคำตอบที่มี would / could
- **แก้กฎเดิม (สัปดาห์ 33):** `tenseless-past-prompt` ข้ามคำหลัง am / is / are (กริยาช่อง 3 ของ present passive ไม่ใช่อดีต: "This table is made of wood"); `pos-sense` อ่านรูปพหูพจน์ของรายการนาม (`forms.plural`) เป็นนาม ("the leaves" ของ leaf ไม่ใช่กริยา leave)
- **กฎจากรีวิว PR 102:** ประตู `passive-question` (error ก่อนวัน 233: is / are + ประธาน 1–3 คำ + กริยาช่อง 3 ในประโยคที่ลงท้ายด้วย ? เช่น "Is it made of wood?", "Where is rice grown?"; คำคุณศัพท์รูปช่อง 3 เช่น tired, closed, married ไม่นับ); `first-determiner` (warning: the / my / your / his / her / its / our / their + first ขณะที่คลังมี first เป็น adverb อย่างเดียว); `use-in-sentence-copy` (warning: `samples[].en` ของ `use_in_sentence` ซ้ำกับประโยคของแบบฝึกอื่นในบทเดียวกัน ไม่นับตัวพิมพ์ เครื่องหมาย และป้ายชื่อผู้พูด)

### สัปดาห์ 34–35 (วัน 232–245) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `passive-past` 232 (was / were + กริยาช่อง 3 ของคลังที่ไม่ใช่คำคุณศัพท์; มี by + ผู้ทำ นับทุกรูปยกเว้น born; tired, bored, married, closed, broken, born, excited, surprised, crowded ... ไม่นับ; past continuous ไม่นับ), `passive-question` 233 อ่าน was / were ด้วยแล้ว (When was the bridge built? Were the houses made of wood?; Were you tired? Was Leo born ...? ไม่นับ), `relative-who-which-that` 239 (นามของคลัง + who / which / that + กริยา: the man who lives here, the bus that goes to the market), `defining-relative` 240 (นาม + who / which / that + ประธาน + กริยา: the cake that Rose made) **ไม่นับเป็น relative:** คำถาม (Who is that? Which bag ...?), that เป็น determiner / สรรพนาม (that book, I like that, I gave the boy that book), so / such ... that, so that, นามที่มีส่วนเติมเต็มของตัวเอง (the news that ..., the idea that ...), กริยาที่สะกดเหมือนนามหลังสรรพนามหรือชื่อ (I hope that, Leo hopes that), เครื่องหมายคั่น (subject: Who ..., Leo's cousin: Which ...), จุลภาคหน้า who / which (non-defining) และช่อง `___` หลัง who อ่านเป็นกริยา (ส่วนขยายแบบประธาน) **zero relative** ("the cake Rose made") ตรวจไม่ได้ถูกและไม่มีประตู
- **`structure-not-yet` (warning):** ตัวตรวจ passive เหลือ perfect passive (has / have been + ช่อง 3, เฟส 4); relative-clause เดิมแยกเป็น `relative-where-whose` (246) และ `non-defining-relative` (เฟส 4: นามหรือชื่อ + จุลภาค + who / which)
- **`relative-form` (error, `relative-form.ts`):** which หลังนามคน (รายการปิด `PERSON_NOUNS` รวมรูปพหูพจน์), who หลังนามสิ่งของของคลัง (ไม่อ่านสัตว์และกลุ่ม: cat, dog, team, family, band, staff ...), ประธานซ้ำ (the man who he lives, the bus that it goes: เฉพาะเมื่อกริยาตามหลังไม่มีกรรม เช่น be / live / go / work เพราะ "the shop which it sells bread" กับ "the bread which it sells" หน้าตาเหมือนกัน), กรรมซ้ำ (the book that I read it, the man who I met him; ไม่อ่าน "the book that I gave him", "the person that I gave it to"), what เป็น relative (the thing what I like; ไม่อ่าน tell / ask / show / know ... + นาม + what) ไม่อ่านการ์ด
- **`relative-accept` (error, `relative-form.ts`):** `translate_th_en.accept` ที่มีส่วนขยายต้องรับ who ↔ that (คน), which ↔ that (สิ่งของ) และรูปละ relative เมื่อ relative เป็นกรรม (the cake Rose made) นามที่ไม่ชัดว่าเป็นคนหรือของ (cat, team) ขอแค่ that ↔ คำที่ใช้; ไม่ขอรูปละในตำแหน่งประธาน
- **`passive-form` (เดิม):** อ่าน was / were อยู่แล้ว (was wrote, were build, was been) เพิ่มเทสต์ยืนยัน; ไม่ต้องเพิ่มกฎ
- **แก้กฎเดิม:** `tenseless-past-prompt` ข้ามกริยาช่อง 3 ของคำถาม passive ปัจจุบัน (Is this ring made of silver?); ตาราง `ADJECTIVES` / `PARTICIPLES` ของตัวตรวจคำตอบ (`equivalents.ts`) เพิ่มคำของสัปดาห์ 34–35 (large, main, huge, normal, common, excellent, awful, fantastic, handsome, ordinary, colourful, helpful; hid) ตามที่เทสต์ของคลังบังคับ
- **รันกับวัน 1–231 และแบบทดสอบ:** past passive 0, passive question 0; relative 6 ครั้ง: ของจริง 4 ครั้งในวัตถุประสงค์ (d040 "two things that are different" ปรากฏเมื่อ thing เป็นนามของคลัง, d163 "a time that is not finished", d177 "a past habit that is over", d209 "two ideas that do not agree") เขียนใหม่แล้ว; ผลบวกลวง 2 ครั้ง (d134 "subject: Who lives", d140 "cousin: Which printer") แก้ที่กฎพร้อมเทสต์; `relative-form` ผลบวกลวง 1 (d140 เดียวกัน); `relative-accept` 0
- **กฎจากรีวิว PR #103 (warning):** `passive-vague-agent` (`collocation-forms.ts`: be + กริยาช่อง 3 + by someone / somebody / people / a man / a woman; ตัด by-phrase ทิ้งหรือบอกผู้ทำจริง), `roleplay-presumes` (`roleplay.ts`: ประโยคคู่สนทนาตั้งแต่ตาที่ 2 ที่ขึ้นต้นด้วยคำตัดสินคำตอบ Great / Good / Wonderful / Wow / Excellent / Perfect / That is fun / I love it ...; Nice, I see, Thank you ใช้ได้), `cast-fixed-facts` ตาราง never เพิ่ม "Ray swimming" (เรย์ว่ายน้ำไม่เป็น d214; learn to swim ไม่นับ) และประโยคที่มี cannot ไม่นับเป็นข้อเท็จจริงบอกเล่า; รันกับ 245 บท + แบบทดสอบ: vague agent 0, Ray swimming 0, roleplay-presumes 2 (d227, d233 แก้แล้ว)

### สัปดาห์ 36–37 (วัน 246–259) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `relative-where-whose` 246 (นามของคลัง + where + ประธาน / ชื่อ / determiner และนาม + whose + นาม / determiner: the place where we met, the woman whose bag is red; เดิมเป็น warning ของ `structure-not-yet`) **ไม่นับ:** คำถาม Where ...? / Whose bag ...? (ไม่มีนามนำหน้า), จุลภาคหรือทวิภาคหน้า where / whose (Excuse me, where ...; Ann, whose bag ...; non-defining), คำถามอ้อมหลัง ask / tell + นาม (Ask the driver where the bus stops) **กริยาวลี:** `phrasal-verbs-1` 253, `phrasal-verbs-2` 254 ประตูหนึ่งตัวต่อหนึ่งรายการคำ (`phrasal verb "turn on"`) วันแรกที่ใช้ได้ = วันที่สอนรายการคำนั้น (รายการที่สอนวัน 253 เป็นของการ์ด phrasal-verbs-1 ที่สอนหลังจากนั้นเป็นของ phrasal-verbs-2; รายการที่ยังไม่มีบทสอนใช้ไม่ได้เลย) รายการที่สอนก่อนวัน 253 (wake up, get up) เป็นวลีเก่า ไม่ถูกกั้น ตัว `phrasal-verb` และ `relative-where-whose` ของ `structure-not-yet` ถูกถอดแล้ว (กริยาวลีที่ไม่มีรายการคำ เช่น set up, carry on ไม่มีตัวตรวจอีก)
- **กริยาวลีในคลัง (`phrasal.ts`):** เก็บแบบเดียวกับ wake up / get up: รายการเดียว `pos: "verb"`, `word: "<กริยา> <คำเล็ก>"`, รูปอดีตใน `forms` ("past": "gave up") คำเล็กที่อ่าน: up down on off out away back in over around for after; แยกได้ (separable) เมื่อคำเล็กไม่ใช่ for / after และไม่อยู่ใน `INSEPARABLE_PHRASALS` (get on, get off, get in, go back, come back, go out, come in: คำเล็กเป็นบุพบทของกรรม) ตัวอ่าน `phrasalUses` เห็นสองแบบ: ติดกัน (turn on the light, looking for; ไม่นับหลัง be ที่เป็น passive + สถานที่ "are put on a truck", ไม่นับประโยคที่ขึ้นต้นด้วย what / where / which "What do you put on your head?", ไม่นับก่อน at "look up at the sky") และแยก (กริยา + สรรพนาม / ชื่อ / determiner + 1–2 คำ + คำเล็ก แล้วจบอนุประโยค: turn the light on, turn it on, please; ไม่นับ "put the cup on the table" เพราะหลัง on เป็นนามวลี)
- **`phrasal-object-order` (error, `phrasal-form.ts`):** สรรพนามกรรมหลังคำเล็กของกริยาวลีที่แยกได้ (turn on it, pick up them, gave up it → turn it on) ไม่อ่าน: กริยาที่แยกไม่ได้ (look for it, get off it), her + นาม (picked up her bag), ประโยคที่ขึ้นต้นด้วย what / where / which, การ์ด
- **`phrasal-object-accept` (error, `phrasal-form.ts`):** `translate_th_en.accept` และ `arrange_words` (answer + accept) ที่มีกริยาวลีแยกได้ + กรรมเป็นคำนาม (determiner + 1–2 คำ หรือชื่อ) ต้องรับทั้งสองตำแหน่งของกรรม (Turn on the light / Turn the light on; Rose picks Leo up / Rose picks up Leo) ตัวตรวจคำตอบไม่ย้ายคำ
- **`relative-form` (เพิ่ม):** which / that หลังนามสถานที่ (`PLACE_NOUNS`) ที่ส่วนขยายไม่มีกรรมและไม่มีบุพบทท้าย (the place which I was born, the town that I live → where หรือ ... live in), who's แทน whose (the man who's car, Who's bag is this?), whose + determiner (whose his car) `PERSON_NOUNS` เพิ่มคนของสัปดาห์ 36 (girlfriend, boyfriend, partner, relative, grandchild, nephew, niece, twin, grandparent) couple / community เป็นนามที่ไม่ชัด (`EITHER`)
- **`wrong-past-form` (เพิ่ม):** put, get, throw, break, know ใน `IRREGULAR_BASES` (putted on, getted up, throwed away, breaked down, knowed); "picked up" เป็นรูปปกติที่ถูก
- **แก้กฎเดิม:** `thai-names` ไม่อ่านสระหน้า (เ แ โ ใ ไ) ของคำถัดไปเป็นท้ายชื่อ (ลีโอเก็บ, แดนเสีย เคยถูกอ่านเป็นชื่อสะกดผิด); ตาราง `ADJECTIVES` / `PARTICIPLES` ของตัวตรวจคำตอบเพิ่ม close, similar, missing, stole
- **รันกับวัน 1–245 และแบบทดสอบ:** ประตู where / whose 0, `relative-form` ส่วนใหม่ 0, `phrasal-object-order` 0, `phrasal-object-accept` 0, `wrong-past-form` ส่วนใหม่ 0; ประตูกริยาวลี 1 ครั้งเป็นของจริง: d241-read-01 "At home Dan put it on." (กริยาวลีแบบแยกก่อนวันสอน ตัวตรวจ regex เดิมมองไม่เห็น) เขียนใหม่เป็น "At home Dan wore it."
- **กฎจากรีวิว PR #105:** `answer-forms` อ่านชื่อ + 's + (นาม 's) + คำคุณศัพท์ (รวมขั้นกว่า / ขั้นสุด) + นามเป็นแสดงความเป็นเจ้าของ (ไม่ขอรูปย่อหรือ strict); `cast-fixed-facts` เตือนเมื่อลูกพี่ลูกน้อง single / ไม่มีแฟน ตั้งแต่วัน 247 (`COUSIN_GIRLFRIEND_DAY`); `phrasal-blank` (warning, `phrasal-form.ts`): ช่อง `fill_blank` หน้าคำเล็กที่ไม่มีกรรมตามหลัง และกริยาวลีที่สอนแล้วอีกตัวใส่ได้ในรูปเดียวกัน (woke / got up) ยกเว้นคำสั่งไทยมีคำแปลของคำตอบ หรือกริยาวลีอีกตัวมีกรรมเสมอในตัวอย่างของคลัง; `roleplay-presumes` เพิ่ม: ประโยคคู่สนทนาตั้งแต่ตาที่ 2 ที่เอ่ยชื่อเฉพาะที่มาจากตัวอย่างคำตอบของตาก่อนเท่านั้น

### สัปดาห์ 38–39 (วัน 260–270, ปิดเฟส 3) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts` + `deduction.ts`):** `modals-deduction` 260 สองตัว: (1) might / mightn't และ may ที่เป็นกริยาช่วย (ตัวอ่านเปลี่ยน May ตัวใหญ่กลางประโยค และ May ต้นประโยคที่ไม่ตามด้วยประธานเป็นชื่อเดือน: "My birthday is in May", "May is hot" ไม่ถูกนับ; "May I come in?" ถูกนับ) (2) must be / can't be / cannot be + สภาวะในรายการปิด `DEDUCTION_STATES` (tired, hungry, asleep, true, wrong, at home ...), นามวลีที่มี a / the / my ... นำ หรือชื่อตัวละคร (He must be tired, It can't be the cat, It must be Rose) **ไม่นับ:** must ที่เป็นกฎ (You must be careful / quiet / safe / ready / late: คำพฤติกรรมไม่อยู่ในรายการ), can't ความสามารถ, maybe (คำเก่า วัน 100) วัน 261 ทบทวน if สามแบบด้วยการ์ดที่ใช้ id เดิม (zero / first / second-conditional) ไม่มีโครงใหม่
- **`modal-base` (เพิ่ม):** might / may อยู่ในรายการกริยาช่วย (It might to rain, She may goes, He mights go); might / may / must + is / are / am / was / were เป็น error (He might is at home, He must is tired; ไม่ใช้กับ can เพราะ "The can is empty"); ชื่อเดือน May ไม่ถูกอ่าน; **รายการกริยาช่วย** ที่คั่นด้วยจุลภาค ทับ หรือข้อความไทย ("Guess with must, might / may and can't", hint "ใช้ might แล้วใช้ can't") ไม่ใช่กริยาช่วยสองตัวติดกัน (`unlistModals`, เจอสองครั้งในสัปดาห์ 38)
- **`deduction-form` (warning, `deduction-form.ts`):** mustn't be / must not be + สภาวะ นามวลี หรือชื่อ → ใช้ can't be (He mustn't be at home ✗ → He can't be at home); warning เพราะ "You mustn't be + พฤติกรรม" เป็นกฎจริง
- **`maybe-form` (error, `deduction-form.ts`):** ประธาน + maybe + สภาวะ / คำคุณศัพท์ของคลัง / นามวลี / at, in, on ("He maybe tired", "It maybe the cat") และประโยคที่ขึ้นต้น May be + ประธาน ("May be he is at home") → Maybe he is ... หรือ He may be ...
- **`structure-not-yet`:** ตัว `might-may-shall` (วัน 260) แยกเป็น `shall` (เฟส 4) เพราะ might / may เป็นประตู error แล้ว; ตัวใหม่ `perfect-modal` (เฟส 4): must / might / may / can't / could / should / would (+ not) + have + กริยาช่อง 3 (He must have been tired; "You must have a ticket", "She might have a cold" ไม่ถูกนับ)
- **`question-word-order`:** might / may เป็นกริยาช่วยของคำถาม (What might it be? ถูก, What it might be? ผิด)
- **`phase-review-coverage` เฟส 3:** วันทบทวน 267–269 ต้องใช้รูปของทุกโครงไวยากรณ์เฟส 3 (วัน 151–270) ที่ตรวจได้อย่างน้อยหนึ่งครั้ง (เดิมมีแค่เฟส 2: 148–149) ข้อความเตือนรายชื่อโครงที่ขาด
- **วันปิดเฟส 3 สอนคำได้:** `validate.ts` รับคำใหม่ในวัน review / challenge ของวัน 267–270 (เหมือน 148–150) วันอื่นยังเป็น error; `week-recycle` แยกกลุ่ม 267–270 อยู่แล้ว (`PHASE_ENDS`) กลุ่มที่มีแต่วันทบทวน คำของวันหนึ่งต้องกลับมาในวันหลังของกลุ่ม
- **รันกับวัน 1–259 และแบบทดสอบ 030–240:** ประตู might / may 2 ครั้งเป็นของจริง: วัตถุประสงค์ d197 และ d202 "Talk about what may happen with if ..." (may ก่อนสอน) เขียนใหม่เป็น "Talk about a possible future with if ..."; must be / can't be 0 (must be careful / quiet / safe ของสัปดาห์ 17 และ checkpoint 120 ไม่ถูกนับตามที่ออกแบบ); `modal-base` ส่วนใหม่ 0, `deduction-form` 0, `maybe-form` 0, `perfect-modal` 0, `shall` 0, `question-word-order` ส่วนใหม่ 0
- **กฎจากรีวิว PR #106 (ทั้งหมด warning):** `cast-fixed-facts` ตาราง `FIXED_PROPS` อ่าน "NAME's NOUN is COLOUR" ข้ามสัปดาห์ (กระเป๋าของแนนสีชมพูตั้งแต่วัน 26, รถของแดนสีน้ำเงินตั้งแต่วัน 27; `cast-props` เทียบได้แค่ภายในสัปดาห์); `blank-choices` เพิ่มคำใบ้ เริ่ม (start / begin) และ กลับมาถึง (get back / come back) ต้องบอกคำอังกฤษในคำสั่ง; `before-speaking-order` (`instruction-order.ts`): คำสั่งที่เขียนว่า ก่อนพูด ใน section ที่อยู่หลัง speaking; `asleep-sleeping-accept` (`instruction-order.ts`): โจทย์ไทยมี หลับอยู่ และ accept มี asleep ต้องรับ sleeping ด้วย **รันกับวัน 1–259 และแบบทดสอบ 030–240:** 0 ครั้งทุกกฎ; กับวัน 260–270 ก่อนแก้ตามรีวิว 7 ครั้ง (d262-write-03, d265-write-03, d265-write-02, d267-write-01, d269-write-01, d270-write-05) ตรงกับข้อที่ผู้ตรวจพบทุกข้อ

### สัปดาห์ 39b–40 (วัน 271–280, เปิดเฟส 4) และกฎใหม่
- **ตัวตรวจของเฟส 4 อยู่วันจริงแล้ว (`structure-not-yet.ts`, warning):** เดิมทุกตัวตั้งไว้วัน 271 (ตัวยึด) ตอนนี้ตามแผน CURRICULUM 7.3: perfect passive (`passive`) 282, reported speech บอกเล่า (`reported-speech`: said that / told me that + ประโยค) 288 (กฎ error `reported-speech-not-yet` ก็ย้ายเป็น 288), `reported-question` (asked (me) if / whether) 295, `reported-command` (told + คน + (not) to; "asked us to write" เป็นรูป ask + คน + to ของเฟส 3 ไม่นับ) 296, `it-adj-to` 310, `third-conditional` (would / wouldn't / 'd have + ช่อง 3) 316, `should-have` 323, `perfect-modal` (must / might / may / can't / could have + ช่อง 3) 330, `non-defining-relative` 331, `shall` 344, `question-tag` 345; `have-got` และ `bare-quote-command` ไม่เป็นต้นแบบเลย (`NEVER_DAY` 366) `there-was-will-be` และ `past-perfect` ถูกถอดออกเพราะเป็นประตู error แล้ว
- **ประตู (error, `grammar-not-yet.ts`):** `there-was-will-be` 271 (there was / were / wasn't / weren't / will be / won't be / there'll be และคำถามที่ขึ้นต้น Was / Were / Will there; "Leo was there" เป็นสถานที่ ไม่นับ), `reflexives` 272 (myself ... themselves; yourself หลัง introduce / about เป็นวลีคำสั่งตั้งแต่วัน 1 ไม่นับ), `past-perfect` 274 (had / hadn't / สรรพนาม'd + (already, never ...) + กริยาช่อง 3 ของคลัง และคำถาม Had + ประธาน + ช่อง 3; หลัง 'd ไม่นับช่อง 3 ที่สะกดเหมือนช่อง 1 เพราะ "I'd come" อาจเป็น would), `past-perfect-story` 275 (past perfect ในประโยคที่มี when: When we arrived, the bus had left; by the time / before / after เป็นของวัน 274)
- **กฎใหม่ (`past-perfect-form.ts`):** `past-perfect-form` (error) had / 'd + อดีตที่ต่างจากช่อง 3 (had went, had saw, she'd ate) และ had been + รูปนั้น (had been went); `reflexive-form` (error) hisself, theirselves, theirself, ourself และ Myself + คำ ที่ต้นประโยค (Myself went → I went); `there-was-plural` (warning) there was / wasn't + many / several / ตัวเลขมากกว่าหนึ่ง / (some / any / no / a lot of) + นามพหูพจน์ของคลัง → there were; there will be ใช้ได้ทั้งสองแบบ ไม่มีกฎ
- **`answer-forms` (เพิ่ม):** สรรพนาม + had + ช่อง 3 ต้องมีรูป 'd และ สรรพนาม'd + ช่อง 3 ต้องมีรูป had (ไม่ใช่ would) ดูตารางการเทียบคำตอบ
- **`weak-form-ipa`:** had /həd/ หรือ /əd/ ในตาราง (คำสั่งที่บอกว่า had เบาต้องมี IPA แบบเบา)
- **ตัวอ่านคำ (`lexicon.ts` tokenize):** สรรพนาม'd + (already / never ...) + ช่อง 3 อ่านเป็น had (เดิมอ่านเป็น would ทุกครั้ง ทำให้ `modal-base` ตัด "we'd missed" ว่าผิด) ช่อง 3 ที่สะกดเหมือนช่อง 1 (`BASE_LIKE_PARTICIPLES`) ยังอ่านเป็น would
- **`question-word-order`:** อนุประโยค when + วลีสถานที่หรือเวลา แล้วตามด้วยประธาน + กริยาช่วย / กริยา เป็นประโยคบอกเล่า ("When we arrived at the hotel the restaurant had closed" ใน accept ที่ไม่มีจุลภาค); รูปอดีตผิดปกติ (got) นับเป็นกริยาของอนุประโยค
- **`tenseless-past-prompt`:** คำตอบต้นแบบที่เป็น had + ช่อง 3 และโจทย์ไทยมี แล้ว (พอ ... ก็ ... ไปแล้ว) ไม่ต้องมีคำบอกอดีต
- **`b1.json`:** คำของเฟส 4 ที่เป็นระดับ B1 อยู่ที่ `content/vocab/oxford-3000/b1.json` (โหลดเหมือน a1 / a2 ตัวตรวจเทียบระดับกับชื่อไฟล์) คำระดับ A1 / A2 ที่สอนในเฟส 4 ยังอยู่ไฟล์ระดับของมัน **บทเรียนวัน 271 ขึ้นไปต้องตั้ง `cefr: "B1"`** (`validate.ts`, error) จึงสอนคำ B1 ได้ บทเฟส 1–3 คงระดับเดิม
- **ตัวเทียบคำตอบ:** `there'll` = `there will`; ตาราง `ADJECTIVES` เพิ่ม whole, previous, freezing, rough และ `PARTICIPLES` เพิ่ม sank (เทสต์ของคลังบังคับ)
- **`thai-names`:** คิด, ขอ อยู่ในรายการคำหลังชื่อ (ค่าการจับชื่อสะกดผิดในบทหลังวัน 150 ลดเหลือ 0.594 เมื่อเพิ่มวัน 271–278 ตอนนี้ 0.614)
- **รันกับวัน 1–270 และแบบทดสอบ 030–240:** การย้ายตัวตรวจเฟส 4 0 ครั้ง (ย้ายไปหลังทั้งหมด), ประตูสี่ตัว 0 ครั้ง ("there was" มีเฉพาะใน accept เสริมของ d236-write ซึ่งได้รับยกเว้น; "was there, too" ใน d244 เป็นสถานที่), `answer-forms` ส่วนใหม่ 2 ครั้งในร่างแรกที่ c210-listen-07 ("I'd not quit my job" คือ would) เป็นผลบวกลวง แก้ที่กฎด้วยรายการช่อง 3 ที่สะกดเหมือนช่อง 1 แล้วเหลือ 0, `past-perfect-form` / `reflexive-form` / `there-was-plural` 0, `weak-form-ipa` ส่วนใหม่ 0, การแก้ `question-word-order` / `tenseless-past-prompt` / tokenize 0 (ทั้งหมดเป็นการอ่านที่แคบลง)
- **กฎจากรีวิว PR #110:** `phrasal-object-accept` อ่าน "NP and NP" เป็นกรรมก้อนเดียว (take off your belt and your jacket ↔ take your belt and your jacket off; ไม่มี determiner หลัง and ต้องเป็นคำเดียวที่จบประโยคหรืออยู่หน้า please); `lone-past-perfect` (warning, `past-perfect-form.ts`): had / 'd + ช่อง 3 ในข้อเขียนตามเสียง เรียงคำ ข้อฟัง ย่อหน้าอ่าน ที่ไม่มีเหตุการณ์ก่อนให้อ้าง (คำ before / after / by the time / when / already / realised / previous / earlier / ago หรือกริยาอดีตในประโยคเดียวกันหรือประโยคก่อน) หรืออยู่หลังประโยคปัจจุบันทันทีโดยไม่มีคำบอกลำดับของตัวเอง → ใช้อดีตธรรมดา; `sample-copies-model` (error, `sense-and-style.ts`, ตั้งแต่วัน 271): sampleAnswer / sample ของ use_in_sentence ที่ทั้งข้อความเท่ากับ audioText หรือ text ของบทเดียวกัน **รันกับวัน 1–280 และแบบทดสอบ 030–270:** ดู FINDINGS หัวข้อรีวิว PR #110

### สัปดาห์ 41–42 (วัน 281–294) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `present-perfect-continuous` 281 (have / has / 've / 's (+ ประธานในคำถาม, not, just ...) + been + กริยา -ing ของคลัง: I have been learning, How long have you been waiting?, Has Mali been painting?; **ไม่นับ:** been to, been + คำคุณศัพท์ (It has been interesting), have ever / never been skiing (= ไปเล่นสกี ประสบการณ์), past continuous), `perfect-passive` 282 (has / have / had / 's / 've + been + ช่อง 3 ที่ไม่ใช่คำคุณศัพท์ ย้ายจาก `structure-not-yet` ที่เป็น warning; tired, married, closed, lost, finished ... ไม่นับ), `reported-statements` 288 (said (to + คน) (that) + ประโยค และ told + คน (that) + ประโยค ย้ายจากกฎ error `reported-speech-not-yet` และตัวตรวจ warning `reported-speech` ซึ่งถูกลบแล้ว; ประโยค = สรรพนาม / there / ชื่อ / determiner + 1–2 คำ แล้วตามด้วยกริยาผันหรือกริยาช่วย หรือสรรพนามที่มีรูปย่อ he'd / she's; **ไม่นับ:** says / say + ประโยค (ปัจจุบัน ใช้ได้ตั้งแต่เฟส 2: Ray says a calm life is a good life, They say they were late), คำพูดตรงที่มี , : หรือเครื่องหมายคำพูดหลัง said, said + นาม (said sorry, said hello), told + คน + to (คำสั่ง วัน 296), told me a story, What he said was true), `reported-time-place` 289 (ประโยคเล่าต่อที่มี that day / that morning, the next / following / previous day / week ..., the day / week before / after)
- **`structure-not-yet` (warning):** ตัวตรวจ `passive` และ `reported-speech` ถูกถอด เหลือ `modal-passive` (be / being + ช่อง 3 + by + ผู้ทำ: will be opened by the mayor, is being repaired by the town) ที่ `NEVER_DAY` เพราะเฟส 4 ไม่สอน passive กับ modal (CURRICULUM 7.6)
- **กฎใหม่ (`reported-form.ts`):** `said-me` (error: said / says / say + me / him / her / us / them + that หรือประธาน → told me / said to me; "Say them again" ไม่นับ), `told-that` (error: told that + ประธาน, told + he / she / we / they → told me that / said that; "I told that story" ไม่นับ), `said-will` (warning: said (that) + ประธาน + will / won't / 'll ในคำตอบต้นแบบและข้อความที่ผู้เรียนเห็น ไม่อ่านคำตอบสำรอง เพราะรูปไม่ถอยถูกเมื่อยังจริงอยู่), `reported-that-accept` (error: `translate_th_en.accept` ที่มีประโยคเล่าต่อต้องรับทั้งมีและไม่มี that หลัง said / said to + คน / told + คน) **ไม่ตรวจ:** คำบอกเวลา / สถานที่ที่ไม่ได้เปลี่ยน ("He said he would come tomorrow" ที่เล่าหลายวันต่อมา) เพราะต้องรู้เวลาในเรื่อง
- **แก้กฎเดิม:** `stative-continuous` อ่าน been + knowing / owning / belonging / liking / costing / understanding / believing (I have been knowing Ann ✗) และเพิ่ม owning / belonging ในรายการเดิม; been + wanting / needing / finding ไม่นับเพราะเป็นภาษาธรรมชาติ (I've been wanting to call you); `weak-form-ipa` รู้จัก been /bɪn/ และ that /ðət/; `present-perfect-time` ไม่นับ since + last ... เป็นเวลาที่จบแล้ว (Ann has been playing the drums since last year; เจอสองครั้งใน d281 และ d287)
- **รันกับวัน 1–280 และแบบทดสอบ 030–270:** ประตู 1 ครั้งเป็นของจริง: d079-pron-02 "She said she met Nan." (เล่าต่อก่อนวันสอน กฎเดิมจับแค่ could / would / was / were / had) เขียนใหม่เป็น "She said hello and met Nan." (IPA ตาม); กฎใหม่และส่วนที่แก้ทั้งหมด 0 ครั้ง
- **กฎจากรีวิว PR 114 (เทสต์ก่อนทุกข้อ):** `relative-form` / `relative-accept` ข้าม said / told (me) + คำบอกเวลา (Monday, week, yesterday ...) + that (`isReportingThat` ใน `grammar-not-yet.ts`: "He said on Monday that ..." เป็นคำพูดที่เล่าต่อ ไม่ใช่ relative clause); `reported-that-accept` ขอ said to + คน เมื่อรับ told + คน และขอรูป "X said yesterday ..." เมื่อโจทย์ไทยวาง เมื่อวาน หลัง บอก (แนนบอกเมื่อวานว่า ...) เท่านั้น; `reported-same-day-shift` (warning, `reported-form.ts`): ข้อความตั้งแต่สองประโยคขึ้นไปที่มีคำพูดเล่าต่อกับ the next day / that day / the following day แต่ทั้งแบบฝึกไม่มีชื่อวัน yesterday / last ... / ago และโจทย์ไทยไม่มีชื่อวัน เมื่อวาน หรือ ที่แล้ว (ประโยคฝึกเดี่ยว เช่น บรรทัด shadowing ไม่อ่าน); `model-length` (warning, `model-length.ts`): `free_write` ที่ระบุช่วงคำ ("(40-50 words)") แล้ว `read_passage` ในบทเดียวกันยาวนอกช่วง; `card-planning-note` (warning): `bodyTh` ของการ์ดหรือกล่องสำนวนที่มี ค้างจาก หรือ สัปดาห์ + เลข และเลขสัปดาห์ (สัปดาห์ 3, สัปดาห์ที่ 3, week 3) ในชื่อบท วัตถุประสงค์ ชื่อส่วน คำสั่ง และ `titleTh` ของการ์ด ทั้งในบทเรียนและแบบทดสอบ (แอปแสดงวันและเฟส ไม่แสดงสัปดาห์; คำบอกเวลา เช่น สัปดาห์หน้า, two weeks ไม่นับ) ส่วนที่ขยายจับชื่อบท 42 บท (วัน 6–147 "Week N review / challenge") จึงเปลี่ยนเป็น "Review: ... / ทบทวน: ..." และ "Challenge: ... / ภารกิจ: ..." แบบบทหลังวัน 150 **รันกับวัน 1–294 และแบบทดสอบ 030–270:** ทุกกฎ 0 ครั้งในบทเก่า; ในร่างก่อนแก้ตามรีวิว `reported-same-day-shift` จะจับ d292-listen-01, d292-speak-02, d293-listen-03 / -04 (ร่างแรกของกฎจับบรรทัดฝึกเดี่ยว 6 ครั้งใน 289 / 292 / 293 จึงจำกัดเฉพาะข้อความสองประโยคขึ้นไป), `model-length` จะจับ d294-read-01 (53 คำ), `card-planning-note` จะจับ d291-read-02; `reported-that-accept` ส่วนใหม่จับ d290-write-04 และ d294-write-02 (เพิ่ม said to me แล้ว)

### สัปดาห์ 43–44 (วัน 295–308) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `reported-questions` 295 สองตัว: (1) asked (+ คน: สรรพนาม ชื่อ หรือ the / my + นาม) + if / whether / where / what / when / why / how / who / which + คำ (She asked if I was ready, He asked me how much it cost) (2) คำถามอ้อม Do / Does / Did + ประธาน + know, Can / Could you tell me / us, I wonder, don't / didn't know + คำถาม / if / whether (Do you know where the bank is?) ย้ายจากตัวตรวจ warning `reported-question` ของ `structure-not-yet`; **ไม่นับ:** คำพูดตรงหลัง asked, asked + นาม (asked her a question), คำถามอ้อมของเฟส 3 ที่ไม่อยู่ในรายการ (find out how planes fly, Tell them where they can eat, I am not sure where Ann is), คำถาม + to (Do you know how to swim?), Do you know a place where ... (relative); `reported-commands` 296: told + คน + (not) to (รวมรูปละกริยา "told him not to.") และ asked + คน + not to ย้ายจากตัวตรวจ warning `reported-command`; **ไม่นับ:** ask / asked + คน + to (รูปกริยาของเฟส 3: asked us to write, asked you to call him back), told + คน + about / that, told the story to her son (to + คำนำหน้านาม / สรรพนาม), tell + คน + to ปัจจุบัน; `although-however` 302: คำ although และ however (ประตูคำ; ทั้งสองคำเป็นรายการคำที่สอนวัน 302 ด้วย); `purpose` 303: in order to + กริยา และ so that + ประธาน (สรรพนาม ชื่อ everyone / nobody / people หรือ the / my + นาม); **ไม่นับ:** to ของจุดประสงค์ธรรมดา (I went to the shop to buy milk: ใช้ได้ตั้งแต่เฟส 2), so + that day, so ... that, So that's why
- **`structure-not-yet`:** ตัวตรวจ `reported-question` และ `reported-command` ถูกถอด (เป็นประตู error แล้ว) ไม่มีตัวตรวจ warning ของเฟส 4 ก่อนวัน 310
- **กฎใหม่ (`reported-form.ts`):** `reported-question-order` (error: asked (+ คน) / Do you know / Can you tell me / I wonder / I don't know + where / when / why / how (much / many / long / far / old / often) / what time + กริยาช่วยหรือ be + ประธาน "asked where was the station", "asked me where did I live", "Do you know where is the bank?"; who / what / which + do / modal + ประธาน "asked what did I want"; who / what + be + สรรพนาม "asked who was he"; if / whether + กริยาช่วย + ประธาน "asked if was he ready"; **ไม่นับ:** คำถามที่คำถามเป็นประธาน "asked who was at the door", "asked what was wrong", "asked which bus was the right one"), `reported-command-form` (error: told / asked + คน + don't, said + me / him ... + to, said to + คน + to, asked / told to + me / him ..., told / asked + คน + not + กริยา, to don't), `if-whether-accept` (error: `translate_th_en.accept` ที่มี asked (+ คน) / know / wonder / tell me + if ต้องรับ whether ด้วย และกลับกัน)
- **กฎใหม่ (`linking-form.ts`):** `although-but` (error: although / even though กับ but ในประโยคเดียวกัน กับดัก แม้ว่า ... แต่ ...), `however-punctuation` (warning: however ที่เชื่อมสองประโยคโดยไม่มีจุดหรืออัฒภาคหน้า หรือขึ้นต้นประโยคโดยไม่มีจุลภาคหลัง; however ระหว่างจุลภาคสองตัว, ", however." ท้ายประโยค, however + much / hard ... (= no matter how), However ตัวใหญ่กลางประโยคที่เป็นการเอ่ยชื่อคำ และคำ however เดี่ยว ๆ เป็นคำตอบเติมคำ ไม่นับ), `so-that-to` (error: so that + to / กริยาเปล่าของคลังที่ไม่ใช่นาม), `for-to` (error: for to + กริยา), `purpose-accept` (error: `translate_th_en` ที่โจทย์ไทยมี เพื่อ: accept ที่มี in order to ต้องรับรูป to ด้วย และ accept ที่มี to + กริยาของคลังหนึ่งที่ซึ่งเป็นจุดประสงค์ (หลังนามหรือคำวิเศษณ์ ไม่ใช่หลัง want / need / told me / easy / how ...) ต้องรับรูป in order to ด้วย; ประโยคที่มี so that ไม่ถูกขอ) ทุกกฎข้อรูปผิดไม่อ่านการ์ด
- **แก้กฎเดิม (เทสต์ก่อนทุกข้อ, ผลบวกลวงที่เจอตอนเขียน):** `clause-order-accept` อ่าน asked (+ คน / ชื่อ / the + นาม) + yesterday / last week / today + if / when เป็นคำถามอ้อม ไม่ใช่เงื่อนไข (เดิมขอรูป "If I had an appointment, the receptionist asked me yesterday"; "tell my teacher if it happens" ยังเป็นเงื่อนไข) และอ่าน **although** เป็นอนุประโยคที่สลับลำดับได้ (Although it was late, we went out ↔ We went out although it was late); `fronted-variant` ไม่ขอให้ย้ายวลีเวลาท้ายประโยคที่มี although / because / but / so (that) / in order to (เคยขอ "Every day although Ray ...", "In the morning I charge my tablet every night so that it is ready"); `could-single-achievement` ไม่อ่าน so that + ประธาน + could (จุดประสงค์ ไม่ใช่ความสำเร็จครั้งเดียว)
- **`thai-names`:** BEFORE เพิ่ม บอก, หรือ และ AFTER เพิ่ม ว่า, เรื่อง (ค่าการจับชื่อสะกดผิดในบทหลังวัน 150 เป็น 0.598 เมื่อเพิ่มวัน 295–308 ตอนนี้ 0.609); ตาราง `ADJECTIVES` ของตัวเทียบคำตอบเพิ่มคำคุณศัพท์ของสัปดาห์ 43–44
- **รันกับวัน 1–294 และแบบทดสอบ 030–270:** ประตูใหม่ 1 ครั้งเป็นของจริง: d289-read-01 ตัวเลือก "The secretary told him not to." (คำสั่งที่เล่าต่อก่อนวัน 296; ตัวตรวจ warning เดิมไม่เห็นเพราะไม่มีกริยาหลัง to) เขียนใหม่เป็น "The secretary lost it."; กฎใหม่ทั้ง 8 ตัวและการแก้กฎเดิม 0 ครั้ง (การแก้กฎเดิมทำให้ตัวตรวจขอน้อยลงเท่านั้น)
- **กฎจากรีวิว PR 118 (เทสต์ก่อนทุกข้อ):** `however-accept` (error, `linking-form.ts`: โจทย์ไทยมี แม้ว่า / ถึงแม้ และ accept มี ", but" ต้องรับ ". However," ด้วย และกลับกัน), `tts-symbols` (warning: # @ & % ในข้อความที่มีเสียงอ่าน: audioText, repeat / shadowing, ย่อหน้าอ่าน, ประโยคคู่สนทนาใน roleplay, ตัวอย่างในการ์ดและคลัง; ข้อละหนึ่งคำเตือน), `turn-opens-however` (warning: ตาที่ขึ้นต้นด้วย However, ต่อจากผู้พูดอีกคน ทั้งในบทสนทนาที่มีป้ายชื่อและใน roleplay), `pos-sense` อ่านอีกทาง: คำที่คลังมีแต่นามตามด้วย -s หลัง he / she / it หรือชื่อที่ขึ้นต้นประโยค (It changes fast; "Leo's class" และ "teach Ann chess" ไม่นับ), `fronted-variant` ข้ามประโยคที่มี however **การตรวจคำตอบ:** ตารางปิด `COMPOUND_PAIRS` (`spelling.ts`) พับ smart phone(s) = smartphone(s), web site(s) = website(s) ก่อนการพับอื่นใน `canonicalAnswer` (ปิดด้วย `strict: true`); ผู้เขียนใส่รูปเดียวพอ **รันกับวัน 1–308 และแบบทดสอบ:** however-accept 2 (บทใหม่, แก้แล้ว), tts-symbols 2 (v-symbol, แก้แล้ว), turn-opens-however 1 (d307, แก้แล้ว), pos-sense ส่วนใหม่ 1 ในบทเก่า (d199-listen-02, แก้แล้ว)

### สัปดาห์ 45–46 (วัน 309–322) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `despite` 309 (คำ despite และ spite: in spite of), `it-adj-to` 310 (It is / was / 's / isn't / will be (+ not / very ...) + คำคุณศัพท์ของคลัง (+ for + คน) + to + กริยาของคลัง และคำถาม Is it ... to ...?; **ไม่นับ:** Nice to meet you (วลีตายตัววัน 1 ไม่มี It), It is time to go (นาม), too / enough + to (วัน 164), next to / close to + สถานที่, going to; ย้ายจากตัวตรวจ warning ของ `structure-not-yet`), `third-conditional` 316 (would / wouldn't / would not + have + ช่อง 3; would have + นาม "I would have a robot" ไม่นับ; ย้ายจาก `structure-not-yet`), `third-conditional-regret` 317 (รูปพูด would've และ สรรพนาม'd + have + ช่อง 3) **`structure-not-yet`:** ไม่มีตัวตรวจ warning ของเฟส 4 ก่อนวัน 323 แล้ว
- **กฎใหม่:** `despite-form` (error, `linking-form.ts`: despite of, in spite ไม่มี of, despite / in spite of + ประโยค (สรรพนาม / ชื่อ + กริยา หรือ the / my + นาม + กริยาช่วย / อดีต); despite the fact that ไม่นับ), `despite-accept` (error: accept ที่มี despite ต้องมีรูป in spite of และกลับกัน), `it-adj-to-form` (error, `it-adj-to-form.ts`: It is + คุณศัพท์ (+ for + คน) + กริยาเปล่า "It is easy learn" และประโยคที่ไม่มี It "Is important to ..."; for to เป็นของ `for-to` เดิม; กริยาที่เป็นนามเปล่าได้ (`BARE_NOUN_VERBS`: It was hard work) ไม่นับ), `it-adj-to-accept` (error: accept "It is ADJ (for X) to V ..." ต้องมีรูป "V-ing ... is ADJ (for X)" และกลับกัน), `third-conditional-form` (error, `third-conditional-form.ts`: would ในก้อน if "If I would have known / If I'd have known / if I would've known" (คำถามอ้อม "I don't know if he would have come" ไม่นับ; `second-conditional-form` จึงไม่รายงานซ้ำกรณี would have + ช่อง 3) และ would / could / should / might / must / 'd + have + อดีตที่ไม่ใช่ช่อง 3 "would have went"), `third-conditional-mixed` (warning: if + had + ช่อง 3 กับ would + กริยาเปล่าในประโยคที่มีเวลาที่จบแล้ว yesterday / last / ago / that day และไม่มี now / today)
- **การตรวจคำตอบ:** ตาราง `CONTRACTIONS` เพิ่ม would've / could've / should've / might've / must've = would / could / ... have (มีความหมายเดียว 've หลัง modal คือ have เสมอ) ใช้ฟังก์ชันเดียวทั้งเครื่องและ server (เทสต์ `would-have-fold.test.ts` ใช้ข้อจริง d317-write-03) ปิดได้ด้วย `strict: true`; 'd ยังไม่พับ (had หรือ would) **`answer-forms`:** 'd ก่อน have อ่านเป็น would เสมอ ("had have" ไม่ใช่อังกฤษ) ข้อความบอกรูปเต็มที่ต้องเพิ่ม; ประโยคเดียวที่มีทั้ง 'd = had และ 'd = would ("If I'd known, I'd have come") ต้องมีครบ 4 แบบ ตัวตรวจขอทีละแบบจนครบ (เทสต์ใน `answer-forms.test.ts`); ตาราง `ADJECTIVES` เพิ่มคำคุณศัพท์ของสัปดาห์ 45–46 (upset ไม่อยู่ เพราะเป็นช่อง 3 ด้วย)
- **`weak-form-ipa`:** have /əv/ (หรือ /həv/) ใน would have
- **แก้กฎเดิม (เทสต์ก่อนทุกข้อ ผลบวกลวงที่เจอตอนเขียน):** `fronted-variant` ไม่ย้ายวลีเวลาข้าม despite / in spite of ("Every morning despite the hot weather, Ray walks"); `clause-order-accept` ไม่สลับ before / after ที่อยู่ในประธานกริยา -ing ("Turning off the gas after you cook is essential"), ไม่ย้ายคำนำหน้านามเดี่ยว ๆ หรือก้อนที่มีกริยาไปเป็นประธาน ("The would have ... if she officer ..."), ใส่การสลับธรรมดาก่อนเมื่อนามเป็นนามทั่วไป (the officer ... she อาจเป็นคนละคน) และอ่าน 'd + ช่อง 3 เป็น had ("if she'd taken" ไม่ใช่ "if she would taken"); `lone-past-perfect` ไม่อ่านก้อน if ของ if แบบที่ 3; `present-perfect-time` ไม่อ่าน would / could / wouldn't / ... + have + ช่อง 3 เป็น present perfect ("I wouldn't have won a prize two years ago")
- **รันกับวัน 1–308 และแบบทดสอบ 10 ชุด (รวม checkpoint 300 ที่ merge เข้ามา):** ประตูใหม่ 4 ตัว 0 ครั้ง (ไม่มี It is + คุณศัพท์ + to, despite หรือ would have + ช่อง 3 ในบทเก่า; "would have a robot" ของสัปดาห์ 30 ไม่นับตามที่ออกแบบ; "Nice to meet you" ไม่มี It จึงไม่นับ), กฎใหม่ 0 ครั้ง ยกเว้นร่างแรกของ `it-adj-to-form` ที่จับ d234-listen-03 "It was hard work, but it was fun." (ผลบวกลวง แก้ที่กฎ), การแก้กฎเดิมทั้งหมด 0 ครั้ง (ขอน้อยลงเท่านั้น)

### สัปดาห์ 47–48 (วัน 323–336) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `should-have` 323 (should / shouldn't / should not have + ช่อง 3, should've และคำถาม Should I have + ช่อง 3; should have + นาม "You should have a ticket" ไม่นับ), `wish` 324 (wish / wishes / wished (+ that) + ประธาน + อดีต / could / would / had / 'd และ If only + ประธาน: I wish I had more time, I wish I could swim, I wish I had gone; **ไม่นับ:** wish + คน + นาม "I wish you a good trip" ของวัน 187, wish to, Make a wish), `perfect-modals-deduction` 330 (must / might / may / can't / cannot / could (+ n't / not) + have + ช่อง 3 และ must've / might've / could've; have + นาม "She might have a cold" ไม่นับ), `non-defining-relative` 331 (นามของคลังหรือชื่อ + จุลภาค + who / which / where / whose + คำที่เริ่มอนุประโยค (กริยา กริยาช่วย ประธาน คำนำหน้านาม ชื่อ นาม) ในประโยคที่ไม่ใช่คำถาม; "Who is that?", "Leo, who is that?", "Excuse me, where is ...?" และรายการคำ "people, which or that" ไม่นับ) สามตัวแรกและตัวสุดท้ายย้ายจากตัวตรวจ warning ของ `structure-not-yet` ซึ่งตอนนี้ไม่มีตัวตรวจของเฟส 4 ก่อนวัน 344
- **กฎใหม่ (`regret-form.ts`):** `modal-of` (error: should / must / would / could / might / may (+ n't) + of + กริยาช่อง 2 / 3 "should of gone"), `wish-form` (error: wish + ประธาน + have / has / am / is / are / can / will / do / don't / กริยา -s ของคลัง "I wish I have", "I wish I can swim"), `wish-would` (warning: I wish I would / we wish we would กับตัวเอง; "I wish you would call" ไม่นับ), `must-past-obligation` (warning: must / mustn't + กริยาเปล่าของคลังในประโยคที่มี yesterday / last ... / ago → had to; must have + ช่อง 3, must be และ must ในอนุประโยคหลัง said / told / that / learned / know / think ไม่นับ), `non-defining-that` (error: ชื่อ + จุลภาค + that + อนุประโยค หรือ นาม + จุลภาค + that ... + จุลภาคที่สอง "My brother, that lives in Bangkok, is ..."; "It was a good day, that is true" ไม่นับ) **ไม่ทำ:** จุลภาคที่หายไปรอบอนุประโยค non-defining หลังชื่อ (กำกวม ตามที่ตกลง)
- **`third-conditional-form` (ขยาย):** อ่าน may / can't / cannot / mustn't / mightn't have + อดีตที่ไม่ใช่ช่อง 3 ด้วย ("should have went", "must have went", "can't have went", "might've saw")
- **การตรวจคำตอบ:** should've / must've / might've พับอยู่แล้วตั้งแต่สัปดาห์ 46; เทสต์ยืนยันว่า shouldn't have = should not have เท่านั้น (ไม่เท่ากับ should've / should have), mustn't = must not และไม่เท่ากับ must've, can't have = cannot have (ผ่านก่อนแก้โค้ด ไม่ต้องแก้) ตาราง `ADJECTIVES` เพิ่มคำคุณศัพท์ของสัปดาห์ 47–48
- **แก้กฎเดิม (เทสต์ก่อนทุกข้อ ผลบวกลวงที่เจอตอนเขียน):** `tenseless-past-prompt` และ `lone-past-perfect` อ่านอดีตหลัง wish / If only เป็นอดีตสมมติ (ฟังก์ชันเดียว `hasUnrealWishLead` ใน `grammar-not-yet.ts`); `wrong-comparative` ไม่อ่าน more free time / more soft drinks เป็นขั้นกว่า (`COMPOUND_NOUNS`); `uncountable-plural` อ่าน and / who / that / which + กริยา -s ของคลังเป็นกริยา (d043 "He goes to bed and sleeps" ติดเมื่อเพิ่มคำนาม sleep); `present-perfect-form` มองข้ามประธานในคำถาม perfect modal ("Why can't it have been ...?")
- **รันกับวัน 1–322 และแบบทดสอบทุกชุด:** ประตูใหม่ 4 ตัว 0 ครั้ง (ร่างแรกของประตู non-defining จับวัตถุประสงค์ d239 "Use who or that for people, which or that for things" แก้ที่กฎ), กฎใหม่ 0 ครั้ง (ร่างแรกของ `must-past-obligation` จับ d312-read-01 "Leo learned that we must not waste water" แก้ที่กฎ), การแก้กฎเดิม 0 ครั้ง (ขอน้อยลงเท่านั้น) บทเก่าไม่ได้แก้

### สัปดาห์ 49–50 (วัน 337–350) และกฎใหม่
- **ประตู (error, `grammar-not-yet.ts`):** `have-something-done` 337 (have / has / had / having / get / gets / got / getting + นามวลี (คำนำหน้านามหรือคำแสดงเจ้าของ + 1–2 คำ หรือ it / them) + กริยาช่อง 3 ในอนุประโยคเดียว: I had my hair cut, Did you get it fixed?, You should have your eyes checked; **ไม่นับ:** present perfect "I have finished the work", คำถามที่ขึ้นต้นด้วย Have / Has / Had หรือคำถาม where / when ... has ("Have the children eaten?", "Where has it gone?"), have + นาม "I have a friend called Tom" (called / named ไม่นับ), "I got a used car", "He has a cut on his hand"), `be-used-to` 338 (be / get (+ not, really, still ...) used to + นามวลี สรรพนาม คุณศัพท์ + นาม หรือ -ing และคำถาม Are you used to ...?; ชื่อ's ก่อน (not) used / getting อ่านเป็น is (`expandIsBeforeUsed`: Emma's not used to ...); **ไม่นับ:** used to + กริยาช่อง 1 (วัน 177) และ passive "This knife is used to cut bread"), `suggestions-shall` 344 (คำ shall ย้ายจากตัวตรวจ warning ของ `structure-not-yet`, รูป Let's (ไม่ใช่คำ let: "Let your voice go up" ในวัตถุประสงค์ d246 / d295 เป็นคำสั่งธรรมดา), Why don't we + กริยา, How about + กริยา -ing; Why don't you ...? (ถามจริงได้) และ How about you / lunch? ไม่นับ), `question-tags` 345 (จุลภาค + กริยาช่วย (+ n't) + สรรพนาม + ? ท้ายประโยค ป้ายผู้พูดและเครื่องหมายคำพูดไม่นับ ย้ายจาก `structure-not-yet` และขยายให้รู้จัก can / will / won't / shall / am) **`structure-not-yet`:** ไม่มีตัวตรวจของเฟส 4 เหลืออีกแล้ว มีแต่รูปที่ไม่สอนเลย (`NEVER_DAY`)
- **กฎใหม่ (`used-to-form.ts`):** `be-used-to-form` (error: ประธานที่เป็นคน + be หรือ get / got / getting + used to + กริยาช่อง 1 ของคลังที่ไม่ใช่คำนาม "I am used to live here", "Are you used to eat rice?"; passive ที่ประธานเป็นสิ่งของและกริยาที่เป็นนามด้วย "I am used to work" ไม่นับ), `used-to-ing` (error: used to / use to + -ing ของกริยาในคลัง โดยไม่มี be / get ข้างหน้า "I used to living", "Did you use to playing"; -ing ที่เป็นคำนาม "the morning" ไม่นับ), `causative-accept` (error: `translate_th_en.accept` ที่มี have + สิ่งของ + ช่อง 3 ต้องมีรูป get ในกาลเดียวกัน และกลับกัน (had ↔ got, is having ↔ is getting, should have ↔ should get); present perfect "I've had my hair cut" ไม่ถูกขอ เพราะ I've got อ่านเป็น have got) **ไม่เป็นกฎ (ความหมาย):** "I cut my hair at the hairdresser's" เป็นอังกฤษที่ถูก (ตัดเอง), "I had cut my hair" (past perfect) แทนการให้ช่างตัด ตัวตรวจแยกความหมายไม่ได้ เป็นหน้าที่ผู้เขียนและผู้ตรวจ
- **กฎใหม่ (`suggestion-form.ts`):** `how-about-form` (error: How about to + กริยา และ How about + กริยาช่อง 1 ของคลังที่ไม่ใช่คำนามหรือสรรพนาม "How about go to the beach?"), `lets-form` (error: Let's to + กริยา, Let's + -ing ของกริยา), `why-dont-we-form` (error: Why don't we / you + to หรือ -ing), `suggestion-accept` (error: `translate_th_en.accept` ที่มีคำชวนแบบหนึ่ง (Shall we + กริยา?, Let's + กริยา, Why don't we + กริยา?, How about + -ing?) ต้องรับอีกสามแบบด้วยคำเดียวกัน ข้อความบอกประโยคที่ขาด; Shall I (การเสนอ) และ Let's not ไม่ถูกอ่าน), `question-tag-form` (error: tag ไม่ใช้กริยาช่วยของประโยค "You like tea, aren't you?", "She can swim, doesn't she?", "You were late, aren't you?", สรรพนามไม่ตรงกับประธาน "It's cold, isn't she?", ประโยคปฏิเสธ + tag ปฏิเสธ "He isn't here, isn't he?"; **warning:** ประโยคบอกเล่า + tag บอกเล่า "You are new, are you?" (echo tag มีจริง แต่ไม่ใช่คำถามกลาง ๆ ที่สอน); **รับ:** I'm ..., aren't I?, have เป็นกริยาแท้รับทั้ง don't you และ haven't you, everyone / nobody ... + they และ was / were สลับได้, never / nobody / nothing เป็นประโยคปฏิเสธ, 's หลังสรรพนามเป็นได้ทั้ง is / has; **ไม่อ่าน:** Let's ..., shall we?, ประโยคคำสั่ง "Close the door, will you?" และประโยคที่หาประธานไม่ได้ "Lovely weather, isn't it?")
- **แก้กฎเดิม (เทสต์ก่อนทุกข้อ, ผลบวกลวงที่เจอตอนเขียน):** `used-to-form` (`pattern-forms.ts`) เลิกบอกว่า be used to ยังไม่สอน (ประตู 338 ทำหน้าที่แทน) และส่งเรื่อง used to + -ing ให้ `used-to-ing` (กฎเดิมยิง "She is getting used to driving"); `pos-sense` อ่าน have / get + นามวลี + ช่อง 3 เป็น causative ไม่ใช่คำนามประสม ("I had my hair cut" เคยถูกเตือนว่าใช้ cut เป็นคำนาม; "He has a magic show" ยังเตือน); `weak-form-ipa` รู้จัก shall /ʃəl/
- **การตรวจคำตอบ:** ตาราง `ADJECTIVES` เพิ่มคำคุณศัพท์ของสัปดาห์ 49–50 และ `PARTICIPLES` เพิ่ม shook (เทสต์ของคลัง `s-folding.test.ts` / `participles.test.ts` บังคับ)
- **รันกับวัน 1–336 และแบบทดสอบ 10 ชุด:** ประตูใหม่ 4 ตัวและกฎใหม่ 8 ตัว 0 ครั้ง ยกเว้นร่างแรกของประตู let ที่จับวัตถุประสงค์ d246 และ d295 ("Let your voice ...") แก้ที่กฎ (ประตูเฉพาะ Let's); การแก้กฎเดิมทั้งหมด 0 ครั้ง (ขอน้อยลงเท่านั้น) บทเก่าไม่ได้แก้
- **กฎจากรีวิว PR 125 (เทสต์ก่อนทุกข้อ):** `future-forms-accept` ไม่ขอรูป going to เมื่อ accept เป็น I'm looking forward to ... (ความรู้สึกตอนนี้ ไม่ใช่นัดหมาย); `look-forward-accept` (error, `translate-variants.ts`: accept ที่มี look forward to ต้องมี I'm / I am looking forward to และกลับกัน); `still-order-accept` (warning: accept ที่มี still isn't / still is not / still don't ... ต้องมีลำดับ is still not / 's still not ด้วย เพราะการพับรูปย่อไม่ย้าย still); `tag-item-instruction` (warning: โจทย์ไทยที่ลงท้าย ใช่ไหม และคำตอบเป็น question tag ต้องเขียน question tag ในคำสั่ง เพราะไม่รับคำถามธรรมดา); `idiom-once` (error, `idiom-note.ts`: สำนวนหนึ่ง (เซลล์แรกของตาราง ตัวพิมพ์เล็ก ยุบช่องว่าง) อยู่ในกล่องสำนวนได้กล่องเดียวทั้งหลักสูตร) **รันกับวัน 1–336 และแบบทดสอบ 11 ชุด (รวม 330):** 0 ครั้งทุกกฎ; กับวัน 337–350 ก่อนแก้: look-forward-accept 2 (d348-write-04, d350-write-03), still-order-accept 1 (d340-write-04), tag-item-instruction 3 (d345-write-02 / -03, d349-write-04) ตรงกับที่รีวิวพบทุกข้อ แก้แล้ว

### สัปดาห์ 51–53 (วัน 351–365) และการแก้กฎ
- **การ์ด:** `opinion-paragraph` (`OPINION_PARAGRAPH_DAY = 351` ใน `grammar-not-yet.ts`) เป็น id การ์ดเท่านั้น ไม่มีประตู (In my opinion, First, Also, However, For example, In conclusion ใช้ได้ทุกวัน)
- **`CLOSING_DAYS`** (`validate.ts`) เพิ่ม `[358, 364]`: วันทบทวนและภารกิจของสัปดาห์ 52 สอนคำได้ (สัปดาห์ทบทวนท้ายเฟส ≤ 12 คำ) วัน 356 และ 365 ยังสอนไม่ได้ (เทสต์ใน `validate.test.ts`)
- **`phase-review-coverage`** เพิ่มเฟส 4: วัน 358–363 ต้องใช้ทุกโครงสร้างของวัน 271–365 ที่ตัวตรวจจับได้ (364 และ 365 เป็นภารกิจ ไม่นับ)
- **`relative-form`**: `PERSON_NOUNS` เพิ่ม pupil(s), candidate(s), leader(s) (ร่างวัน 364 "my pupils who read ..." ถูกบอกว่าเป็นสิ่งของ)
- **การตรวจคำตอบ:** `ADJECTIVES` เพิ่ม general, social, positive, negative, ambitious, independent, patient, likely, effective, final (เทสต์ของคลังจาก PR 125 บังคับ; qualified เป็นรูป -ed จึงไม่ต้องเพิ่ม)
- **กฎจากรีวิว PR 126 (`finale-checks.ts`, เทสต์ก่อน):** `model-meets-checklist` (error: ในบทภารกิจ รายการตรวจในคำสั่งหรือใน `checklist[].th` ของ free_write / speak_answer ที่อ้างกลุ่มภาษาอังกฤษ "(although, therefore, despite หรือ so that)" หรือ "ขึ้นต้นด้วย Also, หรือ In addition," ต้องมีอย่างน้อยหนึ่งรูปของทุกกลุ่มในข้อความตัวอย่าง read_passage / listening ของบท), `opener-not-last` (error: accept ของ translate_th_en และ answer / accept ของ arrange_words ห้ามจบด้วย in conclusion, however, for example, in addition, therefore; ไม่อ่าน in my opinion และ first), `student-accept` (warning: Thai มี นักเรียน และรับ pupil แต่ไม่มี student)
- **เทสต์หน้า `/day/[day]` และ `/practice`:** เคยใช้วัน 365 เป็น "ไม่มีไฟล์บทเรียน" ตอนนี้มีครบ 365 วัน จึงจำลองไฟล์หายด้วย mock (`missing`) แทน


### หลังครบหลักสูตร: เสียงของผู้เรียนแบบเดียว และผลบวกลวง 3 ตัว (2026-12-06)
- **`learner-sample-voice` (error, `learner-voice.ts`):** ภาษาไทยที่เป็นคำพูดของผู้เรียนเองใช้เสียงเดียว คือ **ฉัน / ค่ะ / คะ** (เจ้าของสั่ง "ปรับให้เหมือนกัน"; นับทั้ง 365 บทและแบบทดสอบ 12 ชุด: 205 บรรทัดใช้ ฉัน / ค่ะ / คะ, 28 บรรทัดใช้ ผม / ครับ จึงเปลี่ยน 28 บรรทัดนั้น) กฎอ่าน **เฉพาะ 2 field** (`LEARNER_VOICE_FIELDS`): `roleplay` → `turns[].sample.th` และ `use_in_sentence` → `samples[].th` แล้ว error เมื่อเจอ ครับ หรือ ผม ที่เป็นสรรพนาม (ผม = เส้นผม ข้ามเมื่อตามด้วยคำที่ชัดว่าเป็นผม: ของ / ยาว / สั้น / สี (ไม่ใช่ สีฟัน) / หยิก / ร่วง / หงอก หรืออยู่หลัง ตัด / สระ / หวี / ทำ / ย้อม / เป่า / ทรง / มัด / เส้น / ไว้ / ดัด / ซอย / ไดร์ / เสย; ไม่ข้ามหน้า ตรง / ดำ / บาง / หนา / ขาว / ยุ่ง / เปียก เพราะขึ้นต้นคำอื่นได้: ผมหนาว, ผมตรงไป, ผมบางครั้ง, ผมดำน้ำ) **ไม่อ่าน:** ประโยคของตัวละครอื่น (`partner.th` ใช้คำลงท้ายตามตัวละครนั้น), โจทย์ `translate_th_en` (ฉัน ในโจทย์คือ "I" ของประโยคใครก็ได้), ตัวอย่างในการ์ด, ชื่อบทและคำสั่ง คำว่า คะ ในคำอื่น (ลงคะแนน) ไม่เป็นปัญหาเพราะกฎไม่ได้หา คะ เขียนใหม่: ผม → ฉัน, ครับ → ค่ะ (บอกเล่า) / คะ (คำถาม, นะคะ)
- **`present-perfect-time`:** ตัดประโยคตรงจุดเริ่มอนุประโยครายงาน (asked / told / said / wondered / know + ไม่เกิน 2 คำ แล้วตามด้วย what / where / when / why / how / who / whether หรือ that / if ที่ตามด้วยประธาน: สรรพนาม, ชื่อ, หรือ determiner + คำนาม; that ที่เป็นสรรพนาม "I have said that last week" ไม่ตัด จึงยัง error) เวลาที่จบแล้วของกริยารายงานจึงไม่ใช่เวลาของ present perfect ในอนุประโยค: "Yesterday my students asked me what I have learned this year" และ "... asked me yesterday what I have learned ..." ผ่าน ส่วน "asked me what I have seen yesterday" ยัง error
- **`structure-not-yet` (have-got):** ไม่นับ have got หลัง modal (would / could / should / might / must / may / will / can, รูปปฏิเสธ และ 'd) เพราะเป็น perfect ของ get (= กลายเป็น / ได้รับ): "she wouldn't have got wet", "I'd have got lost"
- **`phoneme-tags` (เสียงของแท็ก):** เสียงที่เป็นก้อนตั้งแต่ 3 หน่วยเสียงขึ้นไป (used to = /ˈjuːstə/) นับว่าอยู่ในข้อแม้ `ipa` ของข้อเอง (repeat_after_me ที่มี `ipa`) เขียนแยกสองคำ ("juːs tə") แต่ไม่ต่อ IPA ของคำในคลังที่แยกกัน (/ʃən/ ไม่อยู่ใน "fish an"); เสียงเดียวหรือสองหน่วยเสียงต้องอยู่ในคำเดียวเหมือนเดิม ข้อที่ติดแท็ก `used to` แล้ว: d338-pron-02, d342-pron-01, c360-speak-03 (`["schwa", "used to"]`) **ไม่ติด:** d343-pron-01 เพราะ IPA เป็น "juːs tu ɪt" (to หน้าสระออก /tu/ ถูกต้อง แต่ไม่ตรงกับ /ˈjuːstə/ ของ intro)

## ภาพจิ๊กซอว์: `content/jigsaw/NNN-<word>.json`

ภาพการ์ตูนของคำศัพท์หนึ่งคำต่อหนึ่งไฟล์ (เจ้าของเปลี่ยนจากภาพละสัปดาห์เมื่อ 2026-12-10; กติกาการเปิดชิ้นและการทายคำอยู่ที่ [PROGRESS.md หัวข้อ 8](PROGRESS.md)) วาดด้วย SVG path บน viewBox 300×300 schema: `src/lib/content/jigsaw-schema.ts` (strict ทุกชั้น) ไวยากรณ์ path: `src/lib/jigsaw/svg-path.ts` กฎของทั้งชุด: `src/lib/content/jigsaw-collection.ts` และ `src/lib/content/rules/jigsaw.ts`

| field | type | หมายเหตุ |
|---|---|---|
| `n` | 1–999 | ลำดับในชุดภาพ ต้องตรงกับเลข 3 หลักในชื่อไฟล์ (`001-cat.json` = 1) |
| `word` | ตัวพิมพ์เล็ก a–z, คั่นด้วยช่องว่างหรือ `-` ได้ทีละตัว (ไม่เกิน 30) | **คำตอบภาษาอังกฤษ** ต้องตรงกับชื่อไฟล์ (ช่องว่างในคำเป็น `-` ในชื่อไฟล์: `ice cream` → `012-ice-cream.json`) |
| `accept` | ไม่บังคับ, 1–5 คำแบบเดียวกับ `word` | คำตอบอื่นที่นับว่าถูก: พหูพจน์, การสะกด UK/US, และคำอื่นที่หมายถึง**ของสิ่งเดียวกัน** (bicycle แทน bike, present แทน gift; เจ้าของตัดสิน 2026-12-13) ไม่รับคำที่กว้างกว่า (bag แทน backpack) ห้ามซ้ำกันและห้ามซ้ำกับ `word` |
| `meaningTh` | ข้อความ 1–40 ตัว | ความหมายภาษาไทยที่แสดงหลังทายถูก |
| `fromDay` | 1–365 | บทที่สอนคำนี้เป็นคำใหม่ |
| `shapes` | `{ d, stroke, fill, width }[]` | 1–120 รูป วาดตามลำดับ (รูปหลังทับรูปก่อน: ใช้ `fill` ทึบเพื่อบังของข้างหลัง) |

ไม่มี `title` อีกแล้ว เพราะชื่อภาพจะบอกคำตอบ

**กฎของทั้งชุด** (ตัวตรวจ content รายงาน และ `getJigsawCollection` ใน server ไม่ยอมเสิร์ฟชุดที่ผิด):
- `n` ไม่ซ้ำ และเรียง 1, 2, 3 … ไม่มีช่องว่าง (กฎ `jigsaw`)
- คำหนึ่งมีภาพเดียว (กฎ `jigsaw`)
- `fromDay` ไม่ลดลงเมื่อ `n` เพิ่ม ภาพจึงไม่เคยถามคำที่ยังไม่ได้เรียนในขณะที่ภาพก่อนหน้ายังรออยู่ (กฎ `jigsaw`)
- บทของ `fromDay` ต้องมีอยู่ และ `word` ต้องอยู่ใน `vocab` ของบทนั้น (เทียบกับ `word` ของคำในคลังแบบตัวพิมพ์เล็ก; ข้อความ error บอกวันที่สอนคำนั้นจริง) (กฎ `jigsaw-lesson`; server ไม่ตรวจข้อนี้ตอนรัน เพราะต้องอ่านบทเรียนทั้งหมด)

**การวาด** (เหมือนเดิมทุกข้อ):
- `d`: SVG path ไม่เกิน 4,000 ตัวอักษร ใช้ได้เฉพาะคำสั่งตัวพิมพ์ใหญ่ (absolute) `M L H V C Q Z` กับตัวเลขธรรมดา (ไม่มี exponent ไม่มีหน่วย) ต้องขึ้นต้นด้วย `M` ตัวคั่นคือช่องว่าง, tab, CR, LF (ไม่รับ NBSP หรือช่องว่าง Unicode อื่น) และจุลภาคได้เฉพาะระหว่างตัวเลขสองตัว ทุกตัวเลข (รวมจุดควบคุม) ต้องอยู่ใน 0–300 ซึ่งพอให้เส้นทั้งเส้นอยู่ในกรอบจริง เพราะเส้นโค้ง `C`/`Q` อยู่ใน convex hull ของจุดปลายและจุดควบคุม ไม่มี `S`/`T` (ใช้จุดควบคุมสะท้อนที่ไม่อยู่ในไฟล์) และไม่มี `A` (ส่วนโค้งโป่งเกินจุดปลาย) วงกลมให้ใช้ `C` 4 เส้น
- `stroke` / `fill`: **ชื่อ token** เท่านั้น จากรายการ `PICTURE_TOKENS`: `none`, `fg`, `muted`, `line`, `accent`, `hint`, `hint-soft`, `surface`, `card`, `pic-green`, `pic-green-soft`, `pic-red`, `pic-red-soft` (มีครบในธีมสว่างและมืด เทสต์ตรวจกับ `globals.css`) ห้ามใส่สีจริง (`#hex`, `rgb()`, ชื่อสี) และไม่มี `good*`/`bad*` เพราะเขียว/แดงในแอปหมายถึงถูก/ผิดเท่านั้น ห้าม `none` ทั้งสองช่อง
  - **สีเฉพาะภาพ `pic-*`** (ตัดสิน 2026-12-13): เขียวใบไม้และแดงมะเขือเทศ มีไว้ให้ต้นไม้ กบ แอปเปิล ฯลฯ ดูเป็นของจริง โทนต่างจาก `good` (เขียวมิ้นต์) และ `bad` (แดงอมชมพู) ใช้ได้ **เฉพาะในภาพคำศัพท์**: ไม่มี utility ของ Tailwind (`bg-pic-green` ไม่มี) และห้ามเอ่ยชื่อใน `src/` นอกไฟล์ที่นิยาม (`src/lib/theme/picture-colours.test.ts` บังคับ) `-soft` เป็นพื้นจางแบบ `hint-soft` สีหลักของภาพยังเป็นน้ำเงิน/ทอง ใช้ `pic-*` เฉพาะส่วนที่ของจริงเป็นเขียว/แดงชัดๆ และอย่าวาดรูปที่ดูเหมือนเครื่องหมายถูก/ผิด (✓ สีเขียว, ✗ สีแดง)
- `width`: ความหนาเส้น 0.5–12 หน่วย viewBox (ตัวแสดงผลใช้ปลายมนและมุมมน)
- **ทุกชิ้นต้องมีภาพ:** ทั้ง 9 ช่องของตาราง 3×3 (ชิ้น 0–8 เรียงแถวจากซ้ายบน) ต้องมีเส้นขอบของรูปที่มองเห็นได้อย่างน้อยหนึ่งรูปผ่าน เป็นการตรวจแบบถูกๆ จากจุดตัวอย่างตามเส้นขอบ **ไม่ใช่เรขาคณิตจริง** (ไม่ดูพื้นที่ข้างในของ `fill` และเส้นที่แค่เฉียดช่องระหว่างจุดตัวอย่างอาจไม่ถูกนับ) ไม่นับ path ที่ยาวศูนย์ (`M 150 150`) และรูปที่ไม่วาดอะไร ยังนับเส้นที่ใช้สีเดียวกับพื้นของกระดาน เพราะยังไม่ได้ตัดสินว่ากระดานในหน้าจอใช้พื้นสีไหน
- อ่านใน server ด้วย `getJigsawCollection()` (ทั้งชุด เรียงตาม `n`; ไม่มีโฟลเดอร์ = `[]`; มีปัญหาใดๆ = throw) และ `getJigsawPicture(n)` (`src/lib/content/repo.ts`) หน้าจอต้องรับภาพผ่าน `getPictureView` (`src/lib/server/jigsaw-view.ts`) ซึ่งตัดคำตอบออกจนกว่าจะทายถูก
- รูปร่างชิ้น: `piecePath(i)` / `PIECE_PATHS` ใน `src/lib/jigsaw/mask.ts` (ขอบนอกตรง ขอบในมีปุ่ม/รอยเว้าแบบจิ๊กซอว์ ใช้เป็น `clipPath` ตัดภาพเป็นชิ้น)

**เพิ่มภาพคำศัพท์:** ภาพใหม่ได้เลข `n` ถัดจากภาพสุดท้าย และ `fromDay` ต้องไม่น้อยกว่าของภาพสุดท้าย (จะแทรกคำของบทก่อนหน้าต้องเลื่อนเลขภาพหลังจากนั้นทั้งหมด ซึ่งเปลี่ยนความหมายของแถวที่ผู้เรียนซื้อ/ทายไปแล้ว: ถามเจ้าของก่อน) เลือกคำนามรูปธรรมจาก `vocab` ของบทที่เรียนแล้ว ที่วาดได้ง่ายและดูแล้วไม่ตีความเป็นคำอื่น วาดเองเป็นการ์ตูน: เส้นขอบหนามน (`fg` ราว 5–8) รูปทรงเรียบเป็นมิตร เติมสีแบนด้วย token ที่อนุญาต และเต็มกรอบจนทั้ง 9 ชิ้นมีภาพ **ห้ามมีตัวอักษรที่สะกดคำตอบในภาพ** และห้ามดาวน์โหลด คัดลอก หรือลอกภาพ ไอคอน หรือฟอนต์ที่มีอยู่ บันทึกเป็น `content/jigsaw/NNN-<word>.json` แล้ว:
1. `make validate` (หรือ `make worktree-check` ซึ่งมีเทสต์ของ content จริง) ต้องผ่าน
2. `docker compose run --rm --no-deps app pnpm jigsaw:preview` เขียน `jigsaw-preview/NNN-<word>.svg` และ `NNN-<word>-pieces.svg` (ภาพพร้อมเส้นแบ่ง 9 ชิ้น สีของธีมมืดอ่านจาก `globals.css`; โฟลเดอร์นี้อยู่ใน `.gitignore`) เปิดดูด้วยตาว่าทุกชิ้นมีอะไรให้เห็น และดูแล้วรู้ว่าเป็นคำนั้นเมื่อเปิดครบ (ตัวสร้างพรีวิวไม่ตรวจกฎ `jigsaw-lesson`: ใช้ข้อ 1)
