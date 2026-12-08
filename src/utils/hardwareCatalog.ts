import type { HardwarePartId } from '../types/smartHome';

export const PART_LABELS: Record<HardwarePartId, { title: string; pin: string; role: string }> = {
  esp32: { title: 'ESP32-DevKitC V4', pin: 'USB 5V / GPIO2', role: 'المتحكم الرئيسي والواي فاي وMQTT' },
  lcd: { title: 'شاشة LCD 16×2 I2C', pin: 'GPIO21 / 22 (0x27)', role: 'عرض القراءات والإنذارات والرسائل المخصصة' },
  dht22: { title: 'حساس الحرارة والرطوبة DHT22', pin: 'GPIO15', role: 'قياس الحرارة والرطوبة وتغذية الثرموستات' },
  mq2: { title: 'حساس الغاز والدخان MQ-2', pin: 'GPIO34 (ADC1)', role: 'كشف تسرب الغاز وتشغيل الشفاط والإنذار' },
  ldr: { title: 'حساس الإضاءة الضوئي LDR', pin: 'GPIO35 (ADC1)', role: 'قياس شدة الضوء والتحكم بالإضاءة الذكية تلقائياً' },
  pir: { title: 'حساس الحركة HC-SR501 PIR', pin: 'GPIO13', role: 'رصد الحركة للإنذار الأمني والإضاءة الليلية' },
  ultrasonic: { title: 'حساس المسافة HC-SR04', pin: 'GPIO32 / 33', role: 'قياس اقتراب الأشخاص أو السيارات عند المدخل' },
  water: { title: 'حساس تسرب المياه', pin: 'GPIO36 (VP ADC1)', role: 'كشف تسرب المياه وإغلاق الصمام الرئيسي تلقائياً' },
  relay: { title: 'المرحل CH1 — حمل التكييف', pin: 'GPIO26', role: 'تشغيل وإيقاف وحدة التكييف (1180W)' },
  valve: { title: 'المرحل CH2 — صمام المياه', pin: 'GPIO14', role: 'صمام أمان كهرومغناطيسي لقطع المياه عند التسرب' },
  servo: { title: 'محرك السيرفو SG90 — قفل الباب', pin: 'GPIO18 (PWM 50Hz)', role: 'فتح وقفل الباب الذكي بزاوية 0°–180°' },
  fan: { title: 'مروحة الشفط والتهوية PWM', pin: 'GPIO25 (LEDC PWM)', role: 'سحب الغاز والرطوبة بسرعة متغيرة 0–100%' },
  rgb: { title: 'الإضاءة الذكية RGB LED', pin: 'GPIO16 / 17 / 19', role: 'إضاءة غرفة ملونة قابلة للتعتيم ومرتبطة بالـLDR' },
  buzzer: { title: 'الصافرة الصوتية Piezo Buzzer', pin: 'GPIO27 (PWM Tone)', role: 'إطلاق صافرات الإنذار والنغمات التحذيرية' },
  keypad: { title: 'لوحة المفاتيح 4×4 وقارئ RFID', pin: 'I2C 0x20 (PCF8574)', role: 'التحقق بالرمز السري أو البطاقة لفتح الباب' },
};

export interface SelfTestStepDef {
  id: string;
  partId: HardwarePartId;
  label: string;
  detail: string;
}

export const HARDWARE_SELF_TEST_STEPS: readonly SelfTestStepDef[] = [
  { id: 'i2c', partId: 'lcd', label: 'فحص ناقل I2C وشاشة LCD 16×2', detail: 'ACK 0x27 & 0x20 + إضاءة خلفية' },
  { id: 'dht', partId: 'dht22', label: 'اختبار حساس الحرارة DHT22', detail: 'GPIO15 → 31.5°C لتجربة الثرموستات' },
  { id: 'relay', partId: 'relay', label: 'فحص مرحل التكييف Relay CH1', detail: 'GPIO26 HIGH → 1180W AC Load' },
  { id: 'mq2-fan', partId: 'fan', label: 'فحص MQ-2 وشفاط التهوية PWM', detail: 'GPIO34 520ppm → GPIO25 Fan 100%' },
  { id: 'ldr-rgb', partId: 'rgb', label: 'فحص LDR والإضاءة الذكية RGB', detail: 'GPIO35 ليل 14% → GPIO16/17/19 ON' },
  { id: 'water-valve', partId: 'valve', label: 'فحص تسرب المياه وصمام الإغلاق', detail: 'GPIO36 78% → GPIO14 Valve SHUT' },
  { id: 'us-pir', partId: 'ultrasonic', label: 'فحص المسافة HC-SR04 وحركة PIR', detail: 'GPIO32/33 24cm + GPIO13 HIGH' },
  { id: 'servo-rfid', partId: 'servo', label: 'فحص قفل الباب SG90 وبطاقة RFID', detail: 'RFID OK → GPIO18 Servo 90° OPEN' },
  { id: 'buzzer', partId: 'buzzer', label: 'فحص الصافرة Piezo Buzzer', detail: 'GPIO27 PWM 1800Hz ثم استعادة الوضع الطبيعي' },
];
