import type { DeviceState, HardwarePartId } from '../../types/smartHome';
import {
  computePowerBudget,
  distanceToEchoUs,
  fanPctToRpm,
  gasPpmToAdc,
  lightPctToAdc,
  servoAngleToPulseUs,
  waterPctToAdc,
} from '../../utils/hardwarePinout';
import {
  GAS_ALARM_PPM,
  GAS_WARNING_PPM,
  PROXIMITY_ALERT_CM,
  WATER_ALARM_PCT,
  formatLcdLine,
} from '../../utils/smartHomeEngine';

interface CircuitBoardSvgProps {
  device: DeviceState;
  selectedPart: HardwarePartId;
  uartBlink: boolean;
  onSelectPart: (part: HardwarePartId) => void;
  onTogglePower: () => void;
  onResetEsp32: () => void;
  onTogglePir: () => void;
  onToggleRelay: () => void;
  onToggleValve: () => void;
  onToggleDoor: () => void;
  onCycleFan: () => void;
  onToggleRgb: () => void;
  onClickBuzzer: () => void;
}

export function CircuitBoardSvg({
  device,
  selectedPart,
  uartBlink,
  onSelectPart,
  onTogglePower,
  onResetEsp32,
  onTogglePir,
  onToggleRelay,
  onToggleValve,
  onToggleDoor,
  onCycleFan,
  onToggleRgb,
  onClickBuzzer,
}: CircuitBoardSvgProps) {
  const on = device.powerOn;
  const gasAdc = gasPpmToAdc(device.gas);
  const ldrAdc = lightPctToAdc(device.light);
  const waterAdc = waterPctToAdc(device.waterLevel);
  const echoUs = distanceToEchoUs(device.distanceCm);
  const servoUs = servoAngleToPulseUs(device.servoAngle);
  const fanRpm = fanPctToRpm(device.fanSpeed);
  const power = computePowerBudget(device);
  const lcdL1 = formatLcdLine(device.lcdLine1);
  const lcdL2 = formatLcdLine(device.lcdLine2);

  const wireProps = (part: HardwarePartId, color: string, active: boolean) => ({
    stroke: on ? color : '#334155',
    strokeWidth: selectedPart === part ? 3.5 : active && on ? 2.5 : 1.7,
    opacity: !on ? 0.35 : selectedPart === part || active ? 1 : 0.6,
    className: on && active ? 'hw-wire-active' : undefined,
  });

  const fanSpinDuration =
    on && device.fanSpeed > 0 ? `${Math.max(0.18, 1.4 - (device.fanSpeed / 100) * 1.15).toFixed(2)}s` : undefined;

  const rgbCss = `rgb(${device.rgbLight.r}, ${device.rgbLight.g}, ${device.rgbLight.b})`;
  const rgbOpacity = on && device.rgbLight.on ? Math.max(0.2, device.rgbLight.brightness / 100) : 0;

  return (
    <div className="w-full overflow-x-auto" dir="ltr">
      <svg
        data-testid="hardware-bench-svg"
        viewBox="0 0 1120 692"
        className="w-full min-w-[780px] h-auto select-none"
        role="img"
        aria-label="محاكي الدائرة الإلكترونية الكامل للـESP32 وجميع أجهزة الهاردوير الذكية"
      >
        <defs>
          <pattern id="pcb-grid-dots" width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" fill="#1e293b" />
          </pattern>
          <radialGradient id="rgb-glow-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={rgbCss} stopOpacity={rgbOpacity * 0.9} />
            <stop offset="100%" stopColor={rgbCss} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* PCB Workbench Background */}
        <rect x="0" y="0" width="1120" height="692" rx="12" fill="#0b1220" />
        <rect x="0" y="0" width="1120" height="692" rx="12" fill="url(#pcb-grid-dots)" />

        {/* === JUMPER WIRES (Orthogonal Bus Channels matching ESP32 Pinout) === */}
        {/* Left Sensors -> ESP32 Left Header */}
        {/* DHT22 -> GPIO15 */}
        <path
          d="M 240 68 H 352 V 215 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('dht22', '#3b82f6', true)}
        />
        {/* MQ-2 -> GPIO34 */}
        <path
          d="M 240 176 H 336 V 255 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('mq2', '#a855f7', device.gas >= GAS_WARNING_PPM)}
        />
        {/* LDR -> GPIO35 */}
        <path
          d="M 240 284 H 320 V 295 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('ldr', '#06b6d4', device.light <= 35 || device.light >= 65)}
        />
        {/* Water Sensor -> GPIO36 (VP) */}
        <path
          d="M 240 392 H 320 V 335 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('water', '#0ea5e9', device.waterLevel >= WATER_ALARM_PCT)}
        />
        {/* PIR -> GPIO13 */}
        <path
          d="M 240 500 H 336 V 375 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('pir', '#f97316', device.motion)}
        />
        {/* HC-SR04 TRIG -> GPIO32 & ECHO -> GPIO33 */}
        <path
          d="M 240 600 H 352 V 415 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('ultrasonic', '#14b8a6', device.distanceCm <= PROXIMITY_ALERT_CM)}
        />
        <path
          d="M 240 622 H 366 V 455 H 404"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('ultrasonic', '#2dd4bf', device.distanceCm <= PROXIMITY_ALERT_CM)}
        />

        {/* Right Bus & Actuators -> ESP32 Right Header */}
        {/* I2C SDA (GPIO21) -> LCD & Keypad */}
        <path
          d="M 656 210 H 710 V 74 H 796"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('lcd', '#22c55e', true)}
        />
        <path
          d="M 710 112 H 684 V 75 H 660"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('keypad', '#22c55e', device.lastAccessStatus !== 'idle')}
        />
        {/* I2C SCL (GPIO22) -> LCD & Keypad */}
        <path
          d="M 656 240 H 726 V 94 H 796"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('lcd', '#eab308', true)}
        />
        <path
          d="M 726 124 H 674 V 94 H 660"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('keypad', '#eab308', device.lastAccessStatus !== 'idle')}
        />
        {/* Relay CH1 AC -> GPIO26 */}
        <path
          d="M 656 280 H 742 V 210 H 796"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('relay', '#10b981', device.relay)}
        />
        {/* Relay CH2 Water Valve -> GPIO14 */}
        <path
          d="M 656 320 H 796"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('valve', '#0ea5e9', device.waterValveClosed)}
        />
        {/* SG90 Servo -> GPIO18 */}
        <path
          d="M 656 360 H 722 V 438 H 796"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('servo', '#f59e0b', device.doorOpen)}
        />
        {/* Exhaust Fan PWM -> GPIO25 (routes through 368 corridor to right box) */}
        <path
          d="M 656 400 H 744 V 368 H 1024 V 374"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('fan', '#06b6d4', device.fanSpeed > 0)}
        />
        {/* Smart RGB LED -> GPIO16/17/19 */}
        <path
          d="M 656 445 H 718 V 592 H 796"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('rgb', '#ec4899', device.rgbLight.on)}
        />
        {/* Piezo Buzzer -> GPIO27 (routes through 520 corridor to right box) */}
        <path
          d="M 656 490 H 752 V 520 H 1024 V 526"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wireProps('buzzer', '#ef4444', device.alarmActive)}
        />

        {/* 5V Power Bus Line from USB Power Bar to ESP32 */}
        <path
          d="M 530 598 V 580"
          fill="none"
          stroke={on ? '#ef4444' : '#334155'}
          strokeWidth="3.5"
        />

        {/* === TOP CENTER: I2C KEYPAD 4x4 & RFID MODULE (0x20) === */}
        <g onClick={() => onSelectPart('keypad')} className="cursor-pointer">
          <rect
            x="400"
            y="20"
            width="260"
            height="112"
            rx="8"
            fill="#1e293b"
            stroke={
              selectedPart === 'keypad'
                ? '#a78bfa'
                : device.lastAccessStatus === 'denied' && on
                  ? '#ef4444'
                  : device.lastAccessStatus === 'granted' && on
                    ? '#22c55e'
                    : '#334155'
            }
            strokeWidth={selectedPart === 'keypad' ? 2.5 : 1.5}
          />
          <text x="414" y="40" className="fill-slate-300 text-[10.5px] font-mono font-bold">
            KEYPAD 4×4 + RFID (I2C 0x20)
          </text>
          {/* Mini 4x4 membrane keys illustration */}
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3].map((col) => (
              <rect
                key={`k-${row}-${col}`}
                x={414 + col * 17}
                y={50 + row * 17}
                width="13"
                height="13"
                rx="2"
                fill={col === 3 ? '#1e3a8a' : '#334155'}
                stroke="#64748b"
                strokeWidth="0.7"
              />
            )),
          )}
          {/* RFID Reader Coil & Status */}
          <rect x="492" y="50" width="154" height="68" rx="6" fill="#0f172a" stroke="#334155" />
          <circle
            cx="512"
            cy="68"
            r="5"
            fill={
              !on
                ? '#334155'
                : device.lastAccessStatus === 'granted'
                  ? '#22c55e'
                  : device.lastAccessStatus === 'denied'
                    ? '#ef4444'
                    : '#38bdf8'
            }
          />
          <text x="524" y="72" className="fill-slate-200 text-[10px] font-mono font-bold">
            {!on
              ? 'OFFLINE'
              : device.keypadBuffer.length > 0
                ? `PIN: ${'*'.repeat(device.keypadBuffer.length)}`
                : device.lastAccessStatus === 'granted'
                  ? 'ACCESS GRANTED'
                  : device.lastAccessStatus === 'denied'
                    ? `DENIED (${device.failedPinAttempts}/3)`
                    : 'RFID / PIN READY'}
          </text>
          <text x="504" y="92" className="fill-slate-400 text-[9px] font-mono">
            PIN: {device.accessPin}# · Click to open
          </text>
          <text x="504" y="108" className="fill-violet-300 text-[9px] font-mono">
            DOOR: {device.doorOpen ? 'UNLOCKED' : 'LOCKED'}
          </text>
        </g>

        {/* === CENTER: ESP32-DevKitC V4 MAIN MCU === */}
        <g onClick={() => onSelectPart('esp32')} className="cursor-pointer">
          <rect
            x="404"
            y="160"
            width="252"
            height="420"
            rx="10"
            fill="#111827"
            stroke={selectedPart === 'esp32' ? '#60a5fa' : '#334155'}
            strokeWidth={selectedPart === 'esp32' ? 2.5 : 1.5}
          />
          {/* PCB RF WiFi Antenna */}
          <rect x="470" y="168" width="120" height="24" rx="3" fill="#0f172a" stroke="#334155" />
          <path
            d="M 482 186 V 174 H 496 V 186 H 510 V 174 H 524 V 186 H 538 V 174 H 552 V 186 H 566 V 174 H 578"
            fill="none"
            stroke="#d97706"
            strokeWidth="2"
          />
          {/* Metallic ESP-WROOM-32 Shield */}
          <rect x="470" y="198" width="120" height="122" rx="6" fill="#cbd5e1" stroke="#64748b" />
          <text x="530" y="232" textAnchor="middle" className="fill-slate-900 text-[11px] font-mono font-bold">
            ESP-WROOM-32
          </text>
          <text x="530" y="250" textAnchor="middle" className="fill-slate-600 text-[9px] font-mono">
            {!on ? 'POWER OFF' : device.booting ? 'BOOTING...' : '240MHz · WiFi'}
          </text>
          <text x="530" y="270" textAnchor="middle" className="fill-slate-700 text-[9.5px] font-mono font-semibold">
            {on ? `${device.rssi} dBm` : '--- dBm'}
          </text>
          <text x="530" y="288" textAnchor="middle" className="fill-slate-600 text-[8.5px] font-mono">
            {on ? `HEAP ${device.freeHeapKb} KB` : 'HALTED'}
          </text>
          <text x="530" y="306" textAnchor="middle" className="fill-blue-700 text-[8.5px] font-mono font-bold">
            {on ? `MQTT ACTIVE` : 'NO POWER'}
          </text>

          {/* Left GPIO Header Pins */}
          {[
            { y: 215, label: 'G15', active: on },
            { y: 255, label: 'G34', active: on && device.gas >= GAS_WARNING_PPM },
            { y: 295, label: 'G35', active: on && device.light <= 35 },
            { y: 335, label: 'G36', active: on && device.waterLevel >= WATER_ALARM_PCT },
            { y: 375, label: 'G13', active: on && device.motion },
            { y: 415, label: 'G32', active: on && device.distanceCm <= PROXIMITY_ALERT_CM },
            { y: 455, label: 'G33', active: on && device.distanceCm <= PROXIMITY_ALERT_CM },
          ].map((p) => (
            <g key={p.label}>
              <circle cx="416" cy={p.y} r="4.5" fill={p.active ? '#facc15' : '#475569'} stroke="#94a3b8" />
              <text x="426" y={p.y + 3} className="fill-slate-300 text-[9.5px] font-mono">
                {p.label}
              </text>
            </g>
          ))}

          {/* Right GPIO Header Pins */}
          {[
            { y: 210, label: 'G21', active: on },
            { y: 240, label: 'G22', active: on },
            { y: 280, label: 'G26', active: on && device.relay },
            { y: 320, label: 'G14', active: on && device.waterValveClosed },
            { y: 360, label: 'G18', active: on && device.doorOpen },
            { y: 400, label: 'G25', active: on && device.fanSpeed > 0 },
            { y: 445, label: 'G16-19', active: on && device.rgbLight.on },
            { y: 490, label: 'G27', active: on && device.alarmActive },
          ].map((p) => (
            <g key={p.label}>
              <circle cx="644" cy={p.y} r="4.5" fill={p.active ? '#facc15' : '#475569'} stroke="#94a3b8" />
              <text x="634" y={p.y + 3} textAnchor="end" className="fill-slate-300 text-[9.5px] font-mono">
                {p.label}
              </text>
            </g>
          ))}

          {/* Onboard LEDs: PWR, IO2, TX/RX */}
          <circle cx="486" cy="364" r="5" fill={on ? '#ef4444' : '#334155'} />
          <text x="486" y="380" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">
            PWR
          </text>

          <circle cx="530" cy="364" r="5" fill={on && uartBlink ? '#22c55e' : '#1e293b'} stroke="#475569" />
          <text x="530" y="380" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">
            TX/RX
          </text>

          <circle
            cx="574"
            cy="364"
            r="5.5"
            fill={on && device.relay ? '#3b82f6' : '#1e293b'}
            stroke="#64748b"
          />
          {on && device.relay && <circle cx="574" cy="364" r="10" fill="#3b82f6" opacity="0.28" />}
          <text x="574" y="380" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">
            IO2
          </text>

          {/* Tactile EN Reset Button */}
          <g
            onClick={(e) => {
              e.stopPropagation();
              onResetEsp32();
            }}
            className="cursor-pointer"
          >
            <rect x="478" y="424" width="46" height="28" rx="4" fill="#334155" stroke="#94a3b8" />
            <circle cx="501" cy="438" r="5.5" fill="#e2e8f0" />
            <text x="501" y="466" textAnchor="middle" className="fill-slate-300 text-[8.5px] font-mono font-semibold">
              EN RESET
            </text>
          </g>

          {/* Tactile BOOT IO0 Button */}
          <g
            onClick={(e) => {
              e.stopPropagation();
              onSelectPart('esp32');
            }}
            className="cursor-pointer"
          >
            <rect x="536" y="424" width="46" height="28" rx="4" fill="#334155" stroke="#94a3b8" />
            <circle cx="559" cy="438" r="5.5" fill="#cbd5e1" />
            <text x="559" y="466" textAnchor="middle" className="fill-slate-300 text-[8.5px] font-mono">
              BOOT IO0
            </text>
          </g>

          {/* CP2102 USB-UART Bridge & Micro USB Port */}
          <rect x="508" y="504" width="44" height="32" rx="3" fill="#1e293b" stroke="#475569" />
          <text x="530" y="523" textAnchor="middle" className="fill-slate-400 text-[7.5px] font-mono">
            CP2102
          </text>
          <rect x="505" y="558" width="50" height="22" rx="3" fill="#94a3b8" stroke="#475569" />
          <text x="530" y="573" textAnchor="middle" className="fill-slate-900 text-[8.5px] font-mono font-bold">
            USB 5V
          </text>
        </g>

        {/* === BOTTOM CENTER: 5V / 3.3V POWER RAIL & ENERGY BUS === */}
        <g
          onClick={onTogglePower}
          className="cursor-pointer"
        >
          <rect
            x="404"
            y="598"
            width="252"
            height="68"
            rx="8"
            fill={on ? '#0f172a' : '#1f2937'}
            stroke={on ? '#22c55e' : '#ef4444'}
            strokeWidth="1.8"
          />
          <rect
            x="418"
            y="614"
            width="62"
            height="34"
            rx="6"
            fill={on ? '#16a34a' : '#dc2626'}
          />
          <text x="449" y="635" textAnchor="middle" className="fill-white text-[10px] font-mono font-bold">
            {on ? 'PWR ON' : 'PWR OFF'}
          </text>
          <text x="492" y="625" className="fill-slate-200 text-[10.5px] font-mono font-bold">
            DC: {power.totalDcMa} mA ({power.dcPowerWatts}W)
          </text>
          <text x="492" y="643" className="fill-emerald-300 text-[10px] font-mono">
            AC LOAD: {power.acLoadWatts} W
          </text>
          <text x="492" y="657" className="fill-slate-400 text-[8.5px] font-mono">
            Click to toggle USB 5V power
          </text>
        </g>

        {/* === LEFT 1: DHT22 TEMP & HUMIDITY === */}
        <g onClick={() => onSelectPart('dht22')} className="cursor-pointer">
          <rect
            x="24"
            y="20"
            width="216"
            height="96"
            rx="8"
            fill="#1e293b"
            stroke={selectedPart === 'dht22' ? '#60a5fa' : '#334155'}
            strokeWidth={selectedPart === 'dht22' ? 2.5 : 1.5}
          />
          <rect x="36" y="34" width="44" height="68" rx="4" fill="#f8fafc" stroke="#cbd5e1" />
          {[44, 54, 64, 74, 84].map((gy) => (
            <line key={gy} x1="43" y1={gy} x2="73" y2={gy} stroke="#cbd5e1" strokeWidth="2" />
          ))}
          <text x="92" y="45" className="fill-slate-300 text-[11px] font-mono font-bold">
            DHT22
          </text>
          <text x="92" y="68" className="fill-sky-400 text-[15px] font-mono font-bold">
            {on ? `${device.temp.toFixed(1)}°C` : '--.-°C'}
          </text>
          <text x="92" y="88" className="fill-teal-300 text-[13px] font-mono">
            {on ? `${device.hum}% RH` : '--% RH'}
          </text>
          <text x="228" y="106" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            GPIO15
          </text>
        </g>

        {/* === LEFT 2: MQ-2 GAS SENSOR === */}
        <g onClick={() => onSelectPart('mq2')} className="cursor-pointer">
          <rect
            x="24"
            y="128"
            width="216"
            height="96"
            rx="8"
            fill={on && device.gas >= GAS_ALARM_PPM ? '#450a0a' : '#1e293b'}
            stroke={
              on && device.gas >= GAS_ALARM_PPM
                ? '#ef4444'
                : selectedPart === 'mq2'
                  ? '#c084fc'
                  : '#334155'
            }
            strokeWidth={selectedPart === 'mq2' || (on && device.gas >= GAS_ALARM_PPM) ? 2.5 : 1.5}
          />
          <circle cx="60" cy="176" r="22" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="2" />
          <circle cx="60" cy="176" r="14" fill="#475569" stroke="#cbd5e1" strokeDasharray="3 2" />
          {on && device.gas >= GAS_WARNING_PPM && (
            <g className="hw-smoke">
              <circle cx="52" cy="156" r="5" fill="#fca5a5" opacity="0.6" />
              <circle cx="66" cy="150" r="6" fill="#f87171" opacity="0.55" />
            </g>
          )}
          <text x="94" y="152" className="fill-slate-300 text-[11px] font-mono font-bold">
            MQ-2 GAS
          </text>
          <text
            x="94"
            y="176"
            className={`text-[15px] font-mono font-bold ${
              on && device.gas >= GAS_ALARM_PPM ? 'fill-rose-400' : 'fill-amber-300'
            }`}
          >
            {on ? `${device.gas} ppm` : 'OFF'}
          </text>
          <text x="94" y="196" className="fill-slate-400 text-[10px] font-mono">
            ADC {on ? gasAdc : 0}
          </text>
          <text x="228" y="214" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            GPIO34
          </text>
        </g>

        {/* === LEFT 3: LDR LIGHT SENSOR === */}
        <g onClick={() => onSelectPart('ldr')} className="cursor-pointer">
          <rect
            x="24"
            y="236"
            width="216"
            height="96"
            rx="8"
            fill="#1e293b"
            stroke={selectedPart === 'ldr' ? '#22d3ee' : '#334155'}
            strokeWidth={selectedPart === 'ldr' ? 2.5 : 1.5}
          />
          <circle
            cx="60"
            cy="284"
            r="20"
            fill={device.light <= 35 ? '#334155' : '#fef3c7'}
            stroke={device.light <= 35 ? '#64748b' : '#d97706'}
            strokeWidth="2"
          />
          <path
            d="M 48 278 Q 60 271 72 278 Q 60 285 48 291 Q 60 297 72 291"
            fill="none"
            stroke={device.light <= 35 ? '#94a3b8' : '#b45309'}
            strokeWidth="2.4"
          />
          <text x="94" y="260" className="fill-slate-300 text-[11px] font-mono font-bold">
            LDR LIGHT
          </text>
          <text x="94" y="284" className="fill-cyan-300 text-[15px] font-mono font-bold">
            {on ? `${device.light}%` : 'OFF'}
          </text>
          <text x="94" y="304" className="fill-slate-400 text-[10px] font-mono">
            ADC {on ? ldrAdc : 0} {device.light <= 35 ? '· NIGHT' : '· DAY'}
          </text>
          <text x="228" y="322" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            GPIO35
          </text>
        </g>

        {/* === LEFT 4: WATER LEAK SENSOR === */}
        <g onClick={() => onSelectPart('water')} className="cursor-pointer">
          <rect
            x="24"
            y="344"
            width="216"
            height="96"
            rx="8"
            fill={on && device.waterLevel >= WATER_ALARM_PCT ? '#0c2a4a' : '#1e293b'}
            stroke={
              on && device.waterLevel >= WATER_ALARM_PCT
                ? '#38bdf8'
                : selectedPart === 'water'
                  ? '#38bdf8'
                  : '#334155'
            }
            strokeWidth={selectedPart === 'water' || (on && device.waterLevel >= WATER_ALARM_PCT) ? 2.5 : 1.5}
          />
          {/* Red PCB Moisture Traces + Live Water Fill */}
          <rect x="38" y="360" width="44" height="64" rx="4" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.2" />
          {[44, 51, 58, 65, 72].map((lx) => (
            <line key={lx} x1={lx} y1="368" x2={lx} y2="416" stroke="#facc15" strokeWidth="2" />
          ))}
          {on && device.waterLevel > 0 && (
            <rect
              x="39"
              y={423 - (device.waterLevel / 100) * 58}
              width="42"
              height={(device.waterLevel / 100) * 58}
              rx="2"
              fill="#38bdf8"
              opacity="0.72"
            />
          )}
          <text x="94" y="368" className="fill-slate-300 text-[11px] font-mono font-bold">
            WATER LEAK
          </text>
          <text
            x="94"
            y="392"
            className={`text-[15px] font-mono font-bold ${
              on && device.waterLevel >= WATER_ALARM_PCT ? 'fill-sky-300' : 'fill-slate-200'
            }`}
          >
            {on ? `${device.waterLevel}%` : 'OFF'}
          </text>
          <text x="94" y="412" className="fill-slate-400 text-[10px] font-mono">
            ADC {on ? waterAdc : 0}
          </text>
          <text x="228" y="430" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            GPIO36 (VP)
          </text>
        </g>

        {/* === LEFT 5: PIR MOTION SENSOR === */}
        <g
          onClick={() => {
            onSelectPart('pir');
            onTogglePir();
          }}
          className="cursor-pointer"
        >
          <rect
            x="24"
            y="452"
            width="216"
            height="96"
            rx="8"
            fill={on && device.motion ? '#431407' : '#1e293b'}
            stroke={on && device.motion ? '#f97316' : selectedPart === 'pir' ? '#fb923c' : '#334155'}
            strokeWidth={selectedPart === 'pir' || (on && device.motion) ? 2.5 : 1.5}
          />
          <circle
            cx="60"
            cy="500"
            r="22"
            fill={on && device.motion ? '#fed7aa' : '#e2e8f0'}
            stroke={on && device.motion ? '#f97316' : '#94a3b8'}
            strokeWidth="2"
          />
          <circle cx="60" cy="500" r="10" fill="none" stroke="#94a3b8" strokeDasharray="3 2" />
          {on && device.motion && (
            <circle cx="60" cy="500" r="24" fill="none" stroke="#fb923c" strokeWidth="2" className="hw-pulse-ring" />
          )}
          <text x="94" y="476" className="fill-slate-300 text-[11px] font-mono font-bold">
            HC-SR501 PIR
          </text>
          <text
            x="94"
            y="500"
            className={`text-[12.5px] font-mono font-bold ${
              on && device.motion ? 'fill-orange-400' : 'fill-slate-400'
            }`}
          >
            {!on ? 'OFF' : device.motion ? 'HIGH (MOTION)' : 'LOW (IDLE)'}
          </text>
          <text x="94" y="520" className="fill-slate-400 text-[9px] font-mono">
            Click to trigger · GPIO13
          </text>
        </g>

        {/* === LEFT 6: HC-SR04 ULTRASONIC DISTANCE SENSOR === */}
        <g onClick={() => onSelectPart('ultrasonic')} className="cursor-pointer">
          <rect
            x="24"
            y="560"
            width="216"
            height="106"
            rx="8"
            fill={on && device.distanceCm <= PROXIMITY_ALERT_CM ? '#042f2e' : '#1e293b'}
            stroke={
              on && device.distanceCm <= PROXIMITY_ALERT_CM
                ? '#14b8a6'
                : selectedPart === 'ultrasonic'
                  ? '#2dd4bf'
                  : '#334155'
            }
            strokeWidth={selectedPart === 'ultrasonic' || (on && device.distanceCm <= PROXIMITY_ALERT_CM) ? 2.5 : 1.5}
          />
          {/* Blue PCB + Twin Silver Ultrasonic Cylinders */}
          <rect x="34" y="576" width="60" height="44" rx="4" fill="#1d4ed8" stroke="#60a5fa" />
          <circle cx="50" cy="598" r="11" fill="#cbd5e1" stroke="#475569" strokeWidth="2" />
          <circle cx="78" cy="598" r="11" fill="#cbd5e1" stroke="#475569" strokeWidth="2" />
          <circle cx="50" cy="598" r="5" fill="#1e293b" />
          <circle cx="78" cy="598" r="5" fill="#1e293b" />
          {on && device.distanceCm <= PROXIMITY_ALERT_CM && (
            <path d="M 46 628 Q 64 640 82 628" fill="none" stroke="#2dd4bf" strokeWidth="2" className="hw-pulse-ring" />
          )}
          <text x="104" y="584" className="fill-slate-300 text-[10.5px] font-mono font-bold">
            HC-SR04 SONAR
          </text>
          <text x="104" y="608" className="fill-teal-300 text-[15px] font-mono font-bold">
            {on ? `${device.distanceCm} cm` : 'OFF'}
          </text>
          <text x="104" y="628" className="fill-slate-400 text-[9.5px] font-mono">
            ECHO {on ? `${echoUs}µs` : '0µs'}
          </text>
          <text x="228" y="654" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            TRIG:32 ECHO:33
          </text>
        </g>

        {/* === RIGHT 1: LCD 16x2 I2C MODULE === */}
        <g onClick={() => onSelectPart('lcd')} className="cursor-pointer">
          <rect
            x="796"
            y="20"
            width="300"
            height="122"
            rx="8"
            fill="#1e293b"
            stroke={selectedPart === 'lcd' ? '#4ade80' : '#334155'}
            strokeWidth={selectedPart === 'lcd' ? 2.5 : 1.5}
          />
          <text x="810" y="38" className="fill-slate-400 text-[9px] font-mono">
            LCD1602 I2C · 0x27 (SDA:21 SCL:22) · BL:{device.lcdBacklight ? 'ON' : 'OFF'}
          </text>
          <rect
            x="810"
            y="46"
            width="272"
            height="82"
            rx="5"
            fill={
              !on
                ? '#111827'
                : !device.lcdBacklight
                  ? '#2f3e1e'
                  : device.alarmActive
                    ? '#dc2626'
                    : '#84b049'
            }
            stroke="#0f172a"
            strokeWidth="3"
          />
          <g opacity={on ? Math.max(0.25, device.lcdContrast / 100) : 0.1}>
            <text
              x="822"
              y="78"
              className={`text-[18px] font-mono font-bold ${
                device.alarmActive ? 'fill-white' : device.lcdBacklight ? 'fill-[#11240a]' : 'fill-[#7da14c]'
              }`}
              xmlSpace="preserve"
            >
              {lcdL1}
            </text>
            <text
              x="822"
              y="108"
              className={`text-[18px] font-mono font-bold ${
                device.alarmActive ? 'fill-white' : device.lcdBacklight ? 'fill-[#11240a]' : 'fill-[#7da14c]'
              }`}
              xmlSpace="preserve"
            >
              {lcdL2}
            </text>
          </g>
        </g>

        {/* === RIGHT 2: RELAY CH1 + AC COOLING LOAD === */}
        <g
          onClick={() => {
            onSelectPart('relay');
            onToggleRelay();
          }}
          className="cursor-pointer"
        >
          <rect
            x="796"
            y="154"
            width="300"
            height="112"
            rx="8"
            fill={on && device.relay ? '#052e16' : '#1e293b'}
            stroke={on && device.relay ? '#22c55e' : selectedPart === 'relay' ? '#4ade80' : '#334155'}
            strokeWidth={selectedPart === 'relay' || (on && device.relay) ? 2.5 : 1.5}
          />
          <text x="812" y="174" className="fill-slate-300 text-[10.5px] font-mono font-bold">
            RELAY CH1 · AC COOLING (GPIO26)
          </text>
          <rect x="812" y="184" width="76" height="52" rx="4" fill="#1d4ed8" stroke="#60a5fa" />
          <text x="850" y="207" textAnchor="middle" className="fill-white text-[8.5px] font-mono font-bold">
            SRD-05VDC
          </text>
          <text x="850" y="222" textAnchor="middle" className="fill-blue-100 text-[8.5px] font-mono">
            10A 250VAC
          </text>

          {/* Armature Switch */}
          <circle cx="912" cy="196" r="3.5" fill="#94a3b8" />
          <circle cx="912" cy="224" r="3.5" fill="#94a3b8" />
          <circle cx="950" cy="210" r="3.5" fill="#facc15" />
          <line
            x1="950"
            y1="210"
            x2="912"
            y2={on && device.relay ? 196 : 224}
            stroke={on && device.relay ? '#4ade80' : '#94a3b8'}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* AC Load Indicator */}
          <circle
            cx="1032"
            cy="210"
            r="26"
            fill={on && device.relay ? '#16a34a' : '#0f172a'}
            stroke={on && device.relay ? '#86efac' : '#475569'}
            strokeWidth="2"
          />
          <text
            x="1032"
            y="207"
            textAnchor="middle"
            className={`text-[9.5px] font-mono font-bold ${on && device.relay ? 'fill-white' : 'fill-slate-400'}`}
          >
            AC UNIT
          </text>
          <text
            x="1032"
            y="221"
            textAnchor="middle"
            className={`text-[9.5px] font-mono font-bold ${on && device.relay ? 'fill-emerald-100' : 'fill-slate-500'}`}
          >
            {on && device.relay ? '1180W' : 'OFF'}
          </text>
          <text x="812" y="254" className="fill-slate-400 text-[9px] font-mono">
            {on && device.relay ? 'ENERGIZED · Click to toggle' : 'IDLE (OPEN) · Click to toggle'}
          </text>
        </g>

        {/* === RIGHT 3: RELAY CH2 + WATER SOLENOID VALVE === */}
        <g
          onClick={() => {
            onSelectPart('valve');
            onToggleValve();
          }}
          className="cursor-pointer"
        >
          <rect
            x="796"
            y="278"
            width="300"
            height="84"
            rx="8"
            fill={on && device.waterValveClosed ? '#450a0a' : '#1e293b'}
            stroke={
              on && device.waterValveClosed ? '#ef4444' : selectedPart === 'valve' ? '#38bdf8' : '#334155'
            }
            strokeWidth={selectedPart === 'valve' || (on && device.waterValveClosed) ? 2.5 : 1.5}
          />
          <text x="812" y="298" className="fill-slate-300 text-[10.5px] font-mono font-bold">
            RELAY CH2 · WATER VALVE (GPIO14)
          </text>
          {/* Pipe + Valve Gate */}
          <rect x="812" y="316" width="118" height="16" rx="4" fill="#0f172a" stroke="#475569" />
          <line
            x1="816"
            y1="324"
            x2="926"
            y2="324"
            stroke={on && !device.waterValveClosed ? '#38bdf8' : '#475569'}
            strokeWidth="5"
            className={on && !device.waterValveClosed ? 'hw-airflow' : undefined}
          />
          <rect
            x="864"
            y="309"
            width="14"
            height="30"
            rx="2"
            fill={on && device.waterValveClosed ? '#ef4444' : '#22c55e'}
          />
          <text
            x="946"
            y="323"
            className={`text-[12px] font-mono font-bold ${
              !on ? 'fill-slate-500' : device.waterValveClosed ? 'fill-rose-400' : 'fill-sky-300'
            }`}
          >
            {!on ? 'OFF' : device.waterValveClosed ? 'VALVE SHUTOFF' : 'FLOW OPEN'}
          </text>
          <text x="946" y="341" className="fill-slate-400 text-[9px] font-mono">
            Click to toggle valve
          </text>
        </g>

        {/* === RIGHT 4A: SG90 SERVO DOOR LOCK (GPIO18) === */}
        <g
          onClick={() => {
            onSelectPart('servo');
            onToggleDoor();
          }}
          className="cursor-pointer"
        >
          <rect
            x="796"
            y="374"
            width="144"
            height="140"
            rx="8"
            fill={on && device.doorOpen ? '#451a03' : '#1e293b'}
            stroke={on && device.doorOpen ? '#f59e0b' : selectedPart === 'servo' ? '#fbbf24' : '#334155'}
            strokeWidth={selectedPart === 'servo' || (on && device.doorOpen) ? 2.5 : 1.5}
          />
          <text x="808" y="394" className="fill-slate-300 text-[10px] font-mono font-bold">
            SG90 SERVO
          </text>
          {/* Blue SG90 Body + Rotating Servo Horn */}
          <rect x="822" y="408" width="92" height="44" rx="5" fill="#2563eb" stroke="#93c5fd" />
          <g transform={`translate(888, 430) rotate(${on ? device.servoAngle - 90 : -90})`}>
            <circle cx="0" cy="0" r="10" fill="#f8fafc" stroke="#475569" strokeWidth="1.5" />
            <rect x="-4" y="-28" width="8" height="30" rx="4" fill="#f8fafc" stroke="#475569" strokeWidth="1.2" />
            <circle cx="0" cy="-21" r="2" fill="#475569" />
          </g>
          <text x="868" y="476" textAnchor="middle" className="fill-amber-300 text-[13px] font-mono font-bold">
            {on ? `${device.servoAngle}° · ${device.doorOpen ? 'OPEN' : 'LOCK'}` : 'OFF'}
          </text>
          <text x="868" y="494" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
            GPIO18 · {on ? `${servoUs}µs` : '0µs'}
          </text>
          <text x="868" y="507" textAnchor="middle" className="fill-slate-500 text-[8.5px] font-mono">
            Click to unlock/lock
          </text>
        </g>

        {/* === RIGHT 4B: EXHAUST FAN PWM (GPIO25) === */}
        <g
          onClick={() => {
            onSelectPart('fan');
            onCycleFan();
          }}
          className="cursor-pointer"
        >
          <rect
            x="952"
            y="374"
            width="144"
            height="140"
            rx="8"
            fill={on && device.fanSpeed > 0 ? '#083344' : '#1e293b'}
            stroke={on && device.fanSpeed > 0 ? '#06b6d4' : selectedPart === 'fan' ? '#22d3ee' : '#334155'}
            strokeWidth={selectedPart === 'fan' || (on && device.fanSpeed > 0) ? 2.5 : 1.5}
          />
          <text x="964" y="394" className="fill-slate-300 text-[10px] font-mono font-bold">
            EXHAUST FAN
          </text>
          {/* Fan Housing + Spinning Blades */}
          <circle cx="1024" cy="434" r="28" fill="#0f172a" stroke="#475569" strokeWidth="2" />
          <g
            className={fanSpinDuration ? 'hw-fan-spin' : undefined}
            style={fanSpinDuration ? { animationDuration: fanSpinDuration } : undefined}
          >
            {[0, 72, 144, 216, 288].map((deg) => (
              <path
                key={deg}
                d="M 1024 434 Q 1036 414 1024 409 Q 1014 416 1024 434 Z"
                fill={on && device.fanSpeed > 0 ? '#22d3ee' : '#64748b'}
                transform={`rotate(${deg} 1024 434)`}
              />
            ))}
            <circle cx="1024" cy="434" r="6" fill="#e2e8f0" />
          </g>
          <text x="1024" y="480" textAnchor="middle" className="fill-cyan-300 text-[13px] font-mono font-bold">
            {on ? `${device.fanSpeed}% PWM` : 'OFF'}
          </text>
          <text x="1024" y="495" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
            GPIO25 · {on ? `${fanRpm} RPM` : '0 RPM'}
          </text>
          <text x="1024" y="507" textAnchor="middle" className="fill-slate-500 text-[8.5px] font-mono">
            Click to step speed
          </text>
        </g>

        {/* === RIGHT 5A: SMART RGB LED (GPIO16/17/19) === */}
        <g
          onClick={() => {
            onSelectPart('rgb');
            onToggleRgb();
          }}
          className="cursor-pointer"
        >
          <rect
            x="796"
            y="526"
            width="144"
            height="146"
            rx="8"
            fill="#1e293b"
            stroke={on && device.rgbLight.on ? rgbCss : selectedPart === 'rgb' ? '#f472b6' : '#334155'}
            strokeWidth={selectedPart === 'rgb' || (on && device.rgbLight.on) ? 2.5 : 1.5}
          />
          <text x="808" y="546" className="fill-slate-300 text-[10px] font-mono font-bold">
            SMART RGB LED
          </text>
          {on && device.rgbLight.on && <circle cx="868" cy="592" r="38" fill="url(#rgb-glow-grad)" />}
          <circle
            cx="868"
            cy="592"
            r="22"
            fill={on && device.rgbLight.on ? rgbCss : '#334155'}
            fillOpacity={on && device.rgbLight.on ? Math.max(0.35, device.rgbLight.brightness / 100) : 1}
            stroke={on && device.rgbLight.on ? '#ffffff' : '#64748b'}
            strokeWidth="2"
          />
          <text x="868" y="636" textAnchor="middle" className="fill-slate-200 text-[12px] font-mono font-bold">
            {!on ? 'OFF' : device.rgbLight.on ? `ON · ${device.rgbLight.brightness}%` : 'OFF'}
          </text>
          <text x="868" y="652" textAnchor="middle" className="fill-slate-400 text-[8.5px] font-mono">
            G16/17/19 · {device.rgbLight.autoByLdr ? 'AUTO-LDR' : 'MAN'}
          </text>
          <text x="868" y="664" textAnchor="middle" className="fill-slate-500 text-[8.5px] font-mono">
            Click to toggle light
          </text>
        </g>

        {/* === RIGHT 5B: PIEZO ACTIVE BUZZER (GPIO27) === */}
        <g
          onClick={() => {
            onSelectPart('buzzer');
            onClickBuzzer();
          }}
          className="cursor-pointer"
        >
          <rect
            x="952"
            y="526"
            width="144"
            height="146"
            rx="8"
            fill={on && device.alarmActive ? '#450a0a' : '#1e293b'}
            stroke={on && device.alarmActive ? '#ef4444' : selectedPart === 'buzzer' ? '#f87171' : '#334155'}
            strokeWidth={selectedPart === 'buzzer' || (on && device.alarmActive) ? 2.5 : 1.5}
          />
          <text x="964" y="546" className="fill-slate-300 text-[10px] font-mono font-bold">
            PIEZO BUZZER
          </text>
          <circle cx="1024" cy="592" r="24" fill="#0f172a" stroke="#64748b" strokeWidth="2" />
          <circle cx="1024" cy="592" r="7" fill={on && device.alarmActive ? '#ef4444' : '#334155'} />
          {on && device.alarmActive && (
            <>
              <circle cx="1024" cy="592" r="28" fill="none" stroke="#f87171" strokeWidth="2" className="hw-pulse-ring" />
              <circle cx="1024" cy="592" r="34" fill="none" stroke="#fca5a5" strokeWidth="1.5" strokeDasharray="4 4" />
            </>
          )}
          <text
            x="1024"
            y="636"
            textAnchor="middle"
            className={`text-[12px] font-mono font-bold ${
              on && device.alarmActive ? 'fill-rose-400' : 'fill-slate-400'
            }`}
          >
            {on && device.alarmActive ? '1800 Hz ALARM' : 'SILENT (0 Hz)'}
          </text>
          <text x="1024" y="652" textAnchor="middle" className="fill-slate-400 text-[8.5px] font-mono">
            GPIO27 · {device.alarmArmed ? 'ARMED' : 'DISARMED'}
          </text>
          <text x="1024" y="664" textAnchor="middle" className="fill-slate-500 text-[8.5px] font-mono">
            {device.alarmActive ? 'Click to mute' : 'Click to test'}
          </text>
        </g>
      </svg>
    </div>
  );
}
