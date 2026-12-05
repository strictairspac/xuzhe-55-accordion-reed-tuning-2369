/**
 * 两台测频台的演示离线测频包。
 *
 * 数据覆盖需求中的全部情形：
 * - 一号台（复点台架）与二号台（高音台架）分开测同一架琴 QIN-055；
 * - C4 推：同一轮配齐，但同轮偏置簧有两条重复记录（需师傅选定）；
 * - D4 推：同轮只有主簧，缺偏置簧（缺列待复测）；
 * - E4 拉：主簧在 15:00 轮、偏置簧在 15:40 补测轮，未同轮测齐；
 * - A4 推：两台各自改过同一片主簧，440.27 vs 440.35 两份读数分歧；
 * - C5 拉：二号台同一轮配齐，可直接签发，证明其他键照常交接；
 * - 晚到旧包：一号台 14:50 初测的 A4 主簧旧值 440.11，在师傅选定后才送达，
 *   不得把已选定的 440.27 改回去。
 */
import type { MeasurePackage, ReedReading } from './merge'

export const DEMO_INSTRUMENT_ID = 'QIN-055'
export const DEMO_INSTRUMENT_NAME = '街坊琴社·双中音手风琴（No.55）'

const BENCH_1 = { benchId: 'bench-1', benchName: '一号测频台·复点台架', operator: '台架员 小周' }
const BENCH_2 = { benchId: 'bench-2', benchName: '二号测频台·高音台架', operator: '台架员 老陈' }

function reading(partial: ReedReading): ReedReading {
  return partial
}

/** 一号台 15:40 导出的离线包（15:00 复点轮为主） */
export function demoPackageBench1(): MeasurePackage {
  const readings: ReedReading[] = [
    reading({
      id: 'B1-C4-P-M', instrumentId: DEMO_INSTRUMENT_ID, key: 'C4', direction: 'push', reed: 'main',
      frequencyHz: 261.86, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:01:10+08:00', revisedAt: '2026-12-05T15:03:00+08:00', rev: 2,
      ...BENCH_1, note: '上推平均三次档位读数。',
    }),
    reading({
      id: 'B1-C4-P-B1', instrumentId: DEMO_INSTRUMENT_ID, key: 'C4', direction: 'push', reed: 'bias',
      frequencyHz: 263.83, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:02:20+08:00', revisedAt: '2026-12-05T15:05:00+08:00', rev: 1,
      ...BENCH_1, note: '先对准主簧，再测偏置列。',
    }),
    reading({
      id: 'B1-C4-P-B2', instrumentId: DEMO_INSTRUMENT_ID, key: 'C4', direction: 'push', reed: 'bias',
      frequencyHz: 263.85, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:05:40+08:00', revisedAt: '2026-12-05T15:06:30+08:00', rev: 2,
      ...BENCH_1, note: '偏置簧复推一次，读数微调，同轮第二条。',
    }),
    reading({
      id: 'B1-D4-P-M', instrumentId: DEMO_INSTRUMENT_ID, key: 'D4', direction: 'push', reed: 'main',
      frequencyHz: 293.66, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:07:10+08:00', revisedAt: '2026-12-05T15:08:00+08:00', rev: 1,
      ...BENCH_1, note: '低音区时间不够，只量到主簧，偏置簧待补。',
    }),
    reading({
      id: 'B1-E4-L-M', instrumentId: DEMO_INSTRUMENT_ID, key: 'E4', direction: 'pull', reed: 'main',
      frequencyHz: 329.9, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:09:15+08:00', revisedAt: '2026-12-05T15:12:00+08:00', rev: 2,
      ...BENCH_1, note: '同一麦克风距，风箱向外。',
    }),
    reading({
      id: 'B1-A4-P-M', instrumentId: DEMO_INSTRUMENT_ID, key: 'A4', direction: 'push', reed: 'main',
      frequencyHz: 440.27, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:11:00+08:00', revisedAt: '2026-12-05T15:18:00+08:00', rev: 3,
      ...BENCH_1, note: '短暖机后换表笔重测，本台已改过一次。',
    }),
    reading({
      id: 'B1-A4-P-B', instrumentId: DEMO_INSTRUMENT_ID, key: 'A4', direction: 'push', reed: 'bias',
      frequencyHz: 443.42, roundId: 'B1-R1500', roundLabel: '15:00 复点轮',
      measuredAt: '2026-12-05T15:12:30+08:00', revisedAt: '2026-12-05T15:13:00+08:00', rev: 1,
      ...BENCH_1, note: '同时试听两列拍频。',
    }),
  ]
  return {
    format: 'huangge-reed-measure-package/v1',
    packageId: 'PKG-B1-20261205-1540',
    instrumentId: DEMO_INSTRUMENT_ID,
    instrumentName: DEMO_INSTRUMENT_NAME,
    benchId: BENCH_1.benchId,
    benchName: BENCH_1.benchName,
    exportedAt: '2026-12-05T15:40:00+08:00',
    rounds: [
      { id: 'B1-R1500', label: '15:00 复点轮', at: '2026-12-05T15:00:00+08:00' },
    ],
    readings,
  }
}

/** 二号台 15:42 导出的离线包（15:30 双簧档轮 + 15:40 补测轮） */
export function demoPackageBench2(): MeasurePackage {
  const readings: ReedReading[] = [
    reading({
      id: 'B2-A4-P-M', instrumentId: DEMO_INSTRUMENT_ID, key: 'A4', direction: 'push', reed: 'main',
      frequencyHz: 440.35, roundId: 'B2-R1530', roundLabel: '15:30 双簧档轮',
      measuredAt: '2026-12-05T15:32:00+08:00', revisedAt: '2026-12-05T15:36:00+08:00', rev: 1,
      ...BENCH_2, note: '二号台独立复核 A4，主簧微调后留下本台读数。',
    }),
    reading({
      id: 'B2-A4-P-B', instrumentId: DEMO_INSTRUMENT_ID, key: 'A4', direction: 'push', reed: 'bias',
      frequencyHz: 443.42, roundId: 'B2-R1530', roundLabel: '15:30 双簧档轮',
      measuredAt: '2026-12-05T15:33:10+08:00', revisedAt: '2026-12-05T15:36:00+08:00', rev: 1,
      ...BENCH_2, note: '偏置读数与一号台一致。',
    }),
    reading({
      id: 'B2-C5-L-M', instrumentId: DEMO_INSTRUMENT_ID, key: 'C5', direction: 'pull', reed: 'main',
      frequencyHz: 523.04, roundId: 'B2-R1530', roundLabel: '15:30 双簧档轮',
      measuredAt: '2026-12-05T15:31:00+08:00', revisedAt: '2026-12-05T15:34:00+08:00', rev: 1,
      ...BENCH_2, note: '拉箱中段读数，避免起音瞬态。',
    }),
    reading({
      id: 'B2-C5-L-B', instrumentId: DEMO_INSTRUMENT_ID, key: 'C5', direction: 'pull', reed: 'bias',
      frequencyHz: 526.79, roundId: 'B2-R1530', roundLabel: '15:30 双簧档轮',
      measuredAt: '2026-12-05T15:32:40+08:00', revisedAt: '2026-12-05T15:34:00+08:00', rev: 1,
      ...BENCH_2, note: '高端目标拍速比低端稍快。',
    }),
    reading({
      id: 'B2-E4-L-B', instrumentId: DEMO_INSTRUMENT_ID, key: 'E4', direction: 'pull', reed: 'bias',
      frequencyHz: 332.44, roundId: 'B2-R1540', roundLabel: '15:40 单簧补测轮',
      measuredAt: '2026-12-05T15:39:00+08:00', revisedAt: '2026-12-05T15:40:00+08:00', rev: 1,
      ...BENCH_2, note: '应一号台请求补量 E4 拉偏置；与一号台主簧不在同一轮。',
    }),
  ]
  return {
    format: 'huangge-reed-measure-package/v1',
    packageId: 'PKG-B2-20261205-1542',
    instrumentId: DEMO_INSTRUMENT_ID,
    instrumentName: DEMO_INSTRUMENT_NAME,
    benchId: BENCH_2.benchId,
    benchName: BENCH_2.benchName,
    exportedAt: '2026-12-05T15:42:00+08:00',
    rounds: [
      { id: 'B2-R1530', label: '15:30 双簧档轮', at: '2026-12-05T15:30:00+08:00' },
      { id: 'B2-R1540', label: '15:40 单簧补测轮', at: '2026-12-05T15:40:00+08:00' },
    ],
    readings,
  }
}

/** 晚到的旧包：一号台 14:40 导出、16:05 才送到工作台 */
export function demoLatePackage(): MeasurePackage {
  return {
    format: 'huangge-reed-measure-package/v1',
    packageId: 'PKG-B1-LATE-20261205-1440',
    instrumentId: DEMO_INSTRUMENT_ID,
    instrumentName: DEMO_INSTRUMENT_NAME,
    benchId: BENCH_1.benchId,
    benchName: BENCH_1.benchName,
    exportedAt: '2026-12-05T14:40:00+08:00',
    rounds: [
      { id: 'B1-R1450', label: '14:50 初测轮', at: '2026-12-05T14:50:00+08:00' },
    ],
    readings: [
      reading({
        id: 'B1-A4-P-M-OLD', instrumentId: DEMO_INSTRUMENT_ID, key: 'A4', direction: 'push', reed: 'main',
        frequencyHz: 440.11, roundId: 'B1-R1450', roundLabel: '14:50 初测轮',
        measuredAt: '2026-12-05T14:56:00+08:00', revisedAt: '2026-12-05T14:57:00+08:00', rev: 1,
        ...BENCH_1, note: '旧离线包补传：暖机前初测值，已被 15:18 修订取代。',
      }),
    ],
  }
}

export const demoPackages = {
  b1: demoPackageBench1,
  b2: demoPackageBench2,
  late: demoLatePackage,
}
