import type { DeviceState, HardwarePartId } from '../../types/smartHome';
import {
  GAS_ALARM_PPM,
  GAS_WARNING_PPM,
  PROXIMITY_ALERT_CM,
  WATER_ALARM_PCT,
  formatLcdLine,
} from '../../utils/smartHomeEngine';
import { fanPctToRpm } from '../../utils/hardwarePinout';

interface SmartRoomTwinProps {
  device: DeviceState;
  selectedPart: HardwarePartId;
  onSelectPart: (part: HardwarePartId) => void;
  onToggleRelay: () => void;
  onToggleValve: () => void;
  onToggleDoor: () => void;
  onCycleFan: () => void;
  onToggleRgb: () => void;
  onTogglePir: () => void;
  onCycleDaylight: () => void;
  onClickBuzzer: () => void;
}

export function SmartRoomTwin({
  device,
  selectedPart,
  onSelectPart,
  onToggleRelay,
  onToggleValve,
  onToggleDoor,
  onCycleFan,
  onToggleRgb,
  onTogglePir,
  onCycleDaylight,
  onClickBuzzer,
}: SmartRoomTwinProps) {
  const on = device.powerOn;
  const isNight = device.light <= 35;
  const isDusk = device.light > 35 && device.light <= 60;
  const skyColor = isNight ? '#0f172a' : isDusk ? '#ea580c' : '#38bdf8';
  const roomAmbientOpacity = Math.max(0.15, Math.min(0.62, (100 - device.light) / 145));

  const rgbCss = `rgb(${device.rgbLight.r}, ${device.rgbLight.g}, ${device.rgbLight.b})`;
  const lampAlpha = on && device.rgbLight.on ? (device.rgbLight.brightness / 100) * 0.45 : 0;

  const fanSpinDuration =
    on && device.fanSpeed > 0 ? `${Math.max(0.16, 1.35 - (device.fanSpeed / 100) * 1.12).toFixed(2)}s` : undefined;

  const lcdL1 = formatLcdLine(device.lcdLine1);
  const lcdL2 = formatLcdLine(device.lcdLine2);

  // Visitor X position outside/near door mapped from distanceCm (2..400)
  const visitorOffset = Math.min(115, Math.max(8, Math.round((device.distanceCm / 300) * 110)));

  return (
    <div className="w-full overflow-x-auto" dir="ltr">
      <svg
        data-testid="smart-room-twin-svg"
        viewBox="0 0 1120 560"
        className="w-full min-w-[740px] h-auto select-none"
        role="img"
        aria-label="التوأم الرقمي التفاعلي للغرفة الذكية مع جميع أجهزة الهاردوير"
      >
        <defs>
          <linearGradient id="room-wall-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#172033" />
          </linearGradient>
          <linearGradient id="lamp-beam" x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor={rgbCss} stopOpacity={lampAlpha * 1.3} />
            <stop offset="100%" stopColor={rgbCss} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="pir-cone" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="ac-cool" x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Exterior Backdrop */}
        <rect x="0" y="0" width="1120" height="560" rx="12" fill="#0b1220" />

        {/* Room Structural Shell */}
        <rect x="30" y="30" width="840" height="470" rx="8" fill="url(#room-wall-grad)" stroke="#334155" strokeWidth="2.5" />
        {/* Floor */}
        <rect x="30" y="420" width="840" height="80" fill="#111827" stroke="#334155" strokeWidth="2" />
        {/* Exterior Porch / Entry Zone on right (x=870..1090) */}
        <rect x="870" y="30" width="220" height="470" rx="8" fill="#0f172a" stroke="#334155" strokeWidth="2" />
        <rect x="870" y="420" width="220" height="80" fill="#1e293b" stroke="#334155" strokeWidth="2" />
        <text x="980" y="54" textAnchor="middle" className="fill-slate-400 text-[10px] font-mono font-bold">
          EXTERIOR ENTRY · HC-SR04
        </text>

        {/* Darkness Overlay controlled by LDR */}
        <rect
          x="32"
          y="32"
          width="836"
          height="386"
          fill="#020617"
          opacity={roomAmbientOpacity}
          pointerEvents="none"
        />

        {/* === SMART RGB CEILING LAMP BEAM === */}
        {on && device.rgbLight.on && (
          <polygon points="450,82 230,420 670,420" fill="url(#lamp-beam)" pointerEvents="none" />
        )}

        {/* === ALARM STROBE TINT === */}
        {on && device.alarmActive && (
          <rect
            x="32"
            y="32"
            width="836"
            height="466"
            fill="#ef4444"
            opacity="0.12"
            pointerEvents="none"
          />
        )}

        {/* === WINDOW + DAYLIGHT / LDR SENSOR (Click to cycle daylight) === */}
        <g
          onClick={() => {
            onSelectPart('ldr');
            onCycleDaylight();
          }}
          className="cursor-pointer"
        >
          <rect
            x="76"
            y="112"
            width="168"
            height="148"
            rx="6"
            fill={skyColor}
            stroke={selectedPart === 'ldr' ? '#22d3ee' : '#64748b'}
            strokeWidth={selectedPart === 'ldr' ? 3 : 2.5}
          />
          {/* Sun / Moon */}
          {isNight ? (
            <>
              <circle cx="195" cy="150" r="16" fill="#fef9c3" />
              <circle cx="202" cy="145" r="14" fill={skyColor} />
              <circle cx="110" cy="144" r="2" fill="#e2e8f0" />
              <circle cx="144" cy="136" r="1.8" fill="#e2e8f0" />
              <circle cx="132" cy="166" r="1.5" fill="#e2e8f0" />
            </>
          ) : (
            <circle cx="188" cy="152" r="20" fill={isDusk ? '#fde047' : '#fef08a'} />
          )}
          {/* Window Mullions */}
          <line x1="160" y1="112" x2="160" y2="260" stroke="#475569" strokeWidth="4" />
          <line x1="76" y1="186" x2="244" y2="186" stroke="#475569" strokeWidth="4" />
          <rect x="76" y="264" width="168" height="22" rx="4" fill="#0f172a" stroke="#334155" />
          <text x="160" y="279" textAnchor="middle" className="fill-cyan-300 text-[10px] font-mono font-bold">
            LDR: {device.light}% ({isNight ? 'NIGHT' : isDusk ? 'DUSK' : 'DAY'}) · Click
          </text>
        </g>

        {/* === SMART RGB CEILING LAMP (Click to toggle) === */}
        <g
          onClick={() => {
            onSelectPart('rgb');
            onToggleRgb();
          }}
          className="cursor-pointer"
        >
          <line x1="450" y1="30" x2="450" y2="62" stroke="#94a3b8" strokeWidth="3" />
          <path d="M 412 80 Q 450 54 488 80 Z" fill="#334155" stroke={selectedPart === 'rgb' ? '#f472b6' : '#64748b'} strokeWidth="2" />
          <ellipse
            cx="450"
            cy="82"
            rx="28"
            ry="10"
            fill={on && device.rgbLight.on ? rgbCss : '#475569'}
            stroke="#e2e8f0"
            strokeWidth="1.5"
          />
          <text x="450" y="106" textAnchor="middle" className="fill-slate-200 text-[10px] font-mono font-bold">
            RGB LAMP: {on && device.rgbLight.on ? `ON ${device.rgbLight.brightness}%` : 'OFF'}
            {device.rgbLight.autoByLdr ? ' (AUTO)' : ''}
          </text>
        </g>

        {/* === SPLIT AC COOLING UNIT — RELAY CH1 (Click to toggle) === */}
        <g
          onClick={() => {
            onSelectPart('relay');
            onToggleRelay();
          }}
          className="cursor-pointer"
        >
          <rect
            x="556"
            y="62"
            width="206"
            height="64"
            rx="8"
            fill="#f1f5f9"
            stroke={on && device.relay ? '#22c55e' : selectedPart === 'relay' ? '#4ade80' : '#64748b'}
            strokeWidth={on && device.relay ? 3 : 2}
          />
          <rect x="572" y="104" width="174" height="10" rx="3" fill="#0f172a" />
          <circle cx="742" cy="82" r="4.5" fill={on && device.relay ? '#22c55e' : '#94a3b8'} />
          <text x="574" y="84" className="fill-slate-800 text-[11px] font-mono font-bold">
            AC RELAY · {device.temp.toFixed(1)}°C
          </text>
          <text x="574" y="98" className="fill-slate-500 text-[9px] font-mono">
            {on && device.relay ? 'COOLING ON (1180W)' : 'STANDBY (OFF)'} · Click
          </text>

          {/* Animated Cool Airflow */}
          {on && device.relay && (
            <g pointerEvents="none">
              <polygon points="580,118 740,118 770,235 550,235" fill="url(#ac-cool)" />
              {[604, 646, 688, 724].map((ax) => (
                <path
                  key={ax}
                  d={`M ${ax} 122 Q ${ax - 8} 158 ${ax + 4} 196`}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.2"
                  className="hw-airflow"
                />
              ))}
            </g>
          )}
        </g>

        {/* === WALL EXHAUST VENTILATION FAN — GPIO25 PWM === */}
        <g
          onClick={() => {
            onSelectPart('fan');
            onCycleFan();
          }}
          className="cursor-pointer"
        >
          <rect
            x="278"
            y="112"
            width="102"
            height="102"
            rx="10"
            fill="#0f172a"
            stroke={on && device.fanSpeed > 0 ? '#06b6d4' : selectedPart === 'fan' ? '#22d3ee' : '#475569'}
            strokeWidth={selectedPart === 'fan' || (on && device.fanSpeed > 0) ? 2.5 : 2}
          />
          <circle cx="329" cy="163" r="36" fill="#1e293b" stroke="#475569" strokeWidth="2" />
          <g
            className={fanSpinDuration ? 'hw-fan-spin' : undefined}
            style={fanSpinDuration ? { animationDuration: fanSpinDuration } : undefined}
          >
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <path
                key={deg}
                d="M 329 163 Q 343 136 329 130 Q 317 139 329 163 Z"
                fill={on && device.fanSpeed > 0 ? '#22d3ee' : '#64748b'}
                transform={`rotate(${deg} 329 163)`}
              />
            ))}
            <circle cx="329" cy="163" r="7" fill="#e2e8f0" />
          </g>
          <text x="329" y="232" textAnchor="middle" className="fill-cyan-300 text-[10px] font-mono font-bold">
            EXHAUST FAN: {device.fanSpeed}% ({fanPctToRpm(device.fanSpeed)} RPM)
          </text>
        </g>

        {/* === MQ-2 GAS STOVE / SMOKE PLUME ZONE === */}
        <g onClick={() => onSelectPart('mq2')} className="cursor-pointer">
          <rect
            x="272"
            y="340"
            width="120"
            height="80"
            rx="6"
            fill="#1e293b"
            stroke={on && device.gas >= GAS_ALARM_PPM ? '#ef4444' : selectedPart === 'mq2' ? '#c084fc' : '#475569'}
            strokeWidth={on && device.gas >= GAS_ALARM_PPM ? 2.5 : 1.5}
          />
          <rect x="288" y="330" width="32" height="10" rx="2" fill="#64748b" />
          <rect x="342" y="330" width="32" height="10" rx="2" fill="#64748b" />
          <text x="332" y="372" textAnchor="middle" className="fill-slate-200 text-[10.5px] font-mono font-bold">
            MQ-2 GAS ZONE
          </text>
          <text
            x="332"
            y="394"
            textAnchor="middle"
            className={`text-[13px] font-mono font-bold ${
              device.gas >= GAS_ALARM_PPM
                ? 'fill-rose-400'
                : device.gas >= GAS_WARNING_PPM
                  ? 'fill-amber-300'
                  : 'fill-emerald-300'
            }`}
          >
            {device.gas} ppm
          </text>
          {on && device.gas >= GAS_WARNING_PPM && (
            <g className="hw-smoke" pointerEvents="none">
              <circle cx="305" cy="312" r="14" fill="#fca5a5" opacity="0.45" />
              <circle cx="336" cy="292" r="18" fill="#f87171" opacity="0.4" />
              <circle cx="362" cy="310" r="12" fill="#fca5a5" opacity="0.38" />
            </g>
          )}
        </g>

        {/* === WATER PIPE + SAFETY VALVE (CH2) + WATER LEAK PUDDLE === */}
        <g onClick={() => onSelectPart('water')} className="cursor-pointer">
          {/* Pipe along lower left wall */}
          <rect x="44" y="346" width="160" height="16" rx="4" fill="#334155" stroke="#64748b" />
          <line
            x1="48"
            y1="354"
            x2="200"
            y2="354"
            stroke={on && !device.waterValveClosed ? '#38bdf8' : '#475569'}
            strokeWidth="6"
            className={on && !device.waterValveClosed ? 'hw-airflow' : undefined}
          />
          {/* Clickable Solenoid Valve */}
          <g
            onClick={(e) => {
              e.stopPropagation();
              onSelectPart('valve');
              onToggleValve();
            }}
          >
            <rect
              x="104"
              y="330"
              width="42"
              height="46"
              rx="5"
              fill={device.waterValveClosed ? '#dc2626' : '#16a34a'}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <text x="125" y="357" textAnchor="middle" className="fill-white text-[9px] font-mono font-bold">
              {device.waterValveClosed ? 'SHUT' : 'OPEN'}
            </text>
          </g>
          {/* Animated Floor Water Leak Puddle */}
          {device.waterLevel > 15 && (
            <ellipse
              cx="154"
              cy="434"
              rx={24 + (device.waterLevel / 100) * 62}
              ry={8 + (device.waterLevel / 100) * 14}
              fill="#0ea5e9"
              opacity={Math.min(0.85, 0.25 + device.waterLevel / 120)}
            />
          )}
          <text x="125" y="405" textAnchor="middle" className="fill-sky-300 text-[10px] font-mono font-bold">
            WATER: {device.waterLevel}% {device.waterLevel >= WATER_ALARM_PCT ? '· LEAK!' : ''}
          </text>
        </g>

        {/* === WALL SENSOR HUB: DHT22 + LCD 16x2 + PIEZO BUZZER === */}
        <g onClick={() => onSelectPart('lcd')} className="cursor-pointer">
          <rect
            x="442"
            y="214"
            width="224"
            height="112"
            rx="8"
            fill="#0f172a"
            stroke={selectedPart === 'lcd' ? '#4ade80' : '#475569'}
            strokeWidth="2"
          />
          <text x="454" y="232" className="fill-slate-400 text-[9px] font-mono">
            WALL PANEL · LCD 16x2 + DHT22
          </text>
          <rect
            x="454"
            y="240"
            width="200"
            height="54"
            rx="4"
            fill={!on ? '#111827' : !device.lcdBacklight ? '#2f3e1e' : device.alarmActive ? '#dc2626' : '#84b049'}
            stroke="#1e293b"
            strokeWidth="2"
          />
          <text
            x="462"
            y="262"
            className={`text-[13px] font-mono font-bold ${device.alarmActive ? 'fill-white' : 'fill-[#11240a]'}`}
            xmlSpace="preserve"
          >
            {lcdL1}
          </text>
          <text
            x="462"
            y="282"
            className={`text-[13px] font-mono font-bold ${device.alarmActive ? 'fill-white' : 'fill-[#11240a]'}`}
            xmlSpace="preserve"
          >
            {lcdL2}
          </text>
          <text x="456" y="314" className="fill-sky-300 text-[10px] font-mono">
            {device.temp.toFixed(1)}°C · {device.hum}%RH
          </text>
        </g>

        {/* Alarm Beacon / Buzzer mounted above panel */}
        <g
          onClick={() => {
            onSelectPart('buzzer');
            onClickBuzzer();
          }}
          className="cursor-pointer"
        >
          <circle
            cx="656"
            cy="214"
            r="16"
            fill={on && device.alarmActive ? '#dc2626' : '#334155'}
            stroke={on && device.alarmActive ? '#fca5a5' : '#64748b'}
            strokeWidth="2"
          />
          {on && device.alarmActive && (
            <circle cx="656" cy="214" r="24" fill="none" stroke="#f87171" strokeWidth="2" className="hw-pulse-ring" />
          )}
          <text x="656" y="217" textAnchor="middle" className="fill-white text-[8px] font-mono font-bold">
            BZ
          </text>
        </g>

        {/* === PIR MOTION DETECTOR ON TOP LEFT CORNER === */}
        <g
          onClick={() => {
            onSelectPart('pir');
            onTogglePir();
          }}
          className="cursor-pointer"
        >
          {on && device.motion && (
            <polygon points="74,64 420,420 140,420" fill="url(#pir-cone)" pointerEvents="none" />
          )}
          <circle
            cx="74"
            cy="64"
            r="16"
            fill={on && device.motion ? '#f97316' : '#334155'}
            stroke={selectedPart === 'pir' ? '#fb923c' : '#94a3b8'}
            strokeWidth="2"
          />
          <text x="98" y="68" className="fill-orange-300 text-[10px] font-mono font-bold">
            PIR: {device.motion ? 'MOTION DETECTED!' : 'IDLE'} · Click
          </text>
        </g>

        {/* === SMART FRONT DOOR + SERVO LOCK + KEYPAD/RFID + ULTRASONIC === */}
        <g
          onClick={() => {
            onSelectPart('servo');
            onToggleDoor();
          }}
          className="cursor-pointer"
        >
          {/* Door Frame */}
          <rect x="756" y="220" width="98" height="200" rx="4" fill="#0f172a" stroke="#64748b" strokeWidth="3" />
          {/* Door Leaf (swings open smoothly when doorOpen) */}
          <polygon
            points={
              device.doorOpen
                ? '760,224 816,244 816,406 760,418'
                : '760,224 850,224 850,418 760,418'
            }
            fill={device.doorOpen ? '#92400e' : '#78350f'}
            stroke="#d97706"
            strokeWidth="2"
          />
          {/* Door Lock Servo Indicator */}
          <circle
            cx={device.doorOpen ? 806 : 836}
            cy="326"
            r="6"
            fill={device.doorOpen ? '#22c55e' : '#ef4444'}
          />
          <text x="805" y="210" textAnchor="middle" className="fill-amber-300 text-[10.5px] font-mono font-bold">
            DOOR: {device.doorOpen ? `OPEN (${device.servoAngle}°)` : 'LOCKED (0°)'}
          </text>
        </g>

        {/* Keypad / RFID Panel beside Door */}
        <g onClick={() => onSelectPart('keypad')} className="cursor-pointer">
          <rect
            x="698"
            y="296"
            width="44"
            height="64"
            rx="5"
            fill="#1e293b"
            stroke={
              device.lastAccessStatus === 'granted'
                ? '#22c55e'
                : device.lastAccessStatus === 'denied'
                  ? '#ef4444'
                  : '#8b5cf6'
            }
            strokeWidth="2"
          />
          <text x="720" y="314" textAnchor="middle" className="fill-violet-300 text-[8px] font-mono font-bold">
            RFID
          </text>
          <text x="720" y="334" textAnchor="middle" className="fill-slate-300 text-[8px] font-mono">
            PIN
          </text>
          <circle
            cx="720"
            cy="348"
            r="4"
            fill={
              device.lastAccessStatus === 'granted'
                ? '#22c55e'
                : device.lastAccessStatus === 'denied'
                  ? '#ef4444'
                  : '#38bdf8'
            }
          />
        </g>

        {/* === EXTERIOR ULTRASONIC PROXIMITY ZONE (HC-SR04) === */}
        <g onClick={() => onSelectPart('ultrasonic')} className="cursor-pointer">
          {/* Ultrasonic Sensor Mounted on Exterior Wall */}
          <rect x="872" y="280" width="16" height="36" rx="3" fill="#2563eb" stroke="#93c5fd" />
          {/* Sonar Waves */}
          {on && (
            <>
              <path
                d="M 896 286 Q 912 298 896 310"
                fill="none"
                stroke="#14b8a6"
                strokeWidth="2"
                opacity="0.7"
              />
              <path
                d="M 910 278 Q 930 298 910 318"
                fill="none"
                stroke="#2dd4bf"
                strokeWidth="2"
                className={device.distanceCm <= PROXIMITY_ALERT_CM ? 'hw-pulse-ring' : undefined}
                opacity="0.6"
              />
            </>
          )}
          {/* Approaching Target / Person Marker */}
          <g transform={`translate(${906 + visitorOffset}, 330)`}>
            <circle cx="0" cy="-28" r="12" fill={device.distanceCm <= PROXIMITY_ALERT_CM ? '#f97316' : '#94a3b8'} />
            <rect x="-12" y="-12" width="24" height="44" rx="8" fill={device.distanceCm <= PROXIMITY_ALERT_CM ? '#ea580c' : '#64748b'} />
          </g>
          <text x="980" y="458" textAnchor="middle" className="fill-teal-300 text-[12px] font-mono font-bold">
            DIST: {device.distanceCm} cm
          </text>
          <text x="980" y="478" textAnchor="middle" className="fill-slate-400 text-[9.5px] font-mono">
            {device.distanceCm <= PROXIMITY_ALERT_CM ? 'APPROACH DETECTED' : 'CLEAR PERIMETER'}
          </text>
        </g>

        {/* Bottom Status Footer Bar */}
        <text x="48" y="534" className="fill-slate-300 text-[11px] font-mono">
          INTERACTIVE DIGITAL TWIN · Click Window (LDR), Lamp (RGB), AC, Exhaust Fan, Valve, PIR, Door, or Buzzer to operate live!
        </text>
      </svg>
    </div>
  );
}
