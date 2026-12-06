// Thai names of the vocab topics (docs/VOCABULARY.md section 3), for the word bank filter. Pure and client-safe.
import type { Topic } from "@/lib/content/schema";

export const TOPIC_LABEL_TH: Readonly<Record<Topic, string>> = {
  greetings: "ทักทาย",
  people_family: "คนและครอบครัว",
  body_health: "ร่างกายและสุขภาพ",
  food_drink: "อาหารและเครื่องดื่ม",
  home: "บ้าน",
  daily_routine: "กิจวัตร",
  time_dates: "เวลาและวันที่",
  numbers_money: "ตัวเลขและเงิน",
  shopping: "ซื้อของ",
  clothes: "เสื้อผ้า",
  places_city: "สถานที่และเมือง",
  travel_transport: "เดินทาง",
  work_study: "งานและการเรียน",
  weather_nature: "อากาศและธรรมชาติ",
  hobbies_sport: "งานอดิเรกและกีฬา",
  technology: "เทคโนโลยี",
  feelings: "ความรู้สึก",
  communication: "การสื่อสาร",
  function_words: "คำเชื่อมและคำไวยากรณ์",
};

export const isTopic = (t: string): t is Topic => Object.hasOwn(TOPIC_LABEL_TH, t);
export const topicLabel = (t: string): string => (isTopic(t) ? TOPIC_LABEL_TH[t] : t);
