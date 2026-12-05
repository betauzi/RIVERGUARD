import {expect,it,vi} from 'vitest';vi.mock('server-only',()=>({}));
vi.mock('./quality-reader',()=>({getQualityMonitoring:vi.fn(async()=>({stations:[],sources:[{id:'iwis',status:'failed',checkedAt:'2026-12-02T00:00:00Z'}]}))}));
vi.mock('./zenodo',()=>({getDataset:vi.fn(async()=>({measurements:[]}))}));
import {assessLocation,assessStation,formatAssessmentText} from './water-assessment-service';
it('returns insufficient data and visible source failure instead of fabricating measurements',async()=>{const r=await assessLocation({latitude:20.4,longitude:99.8,purpose:'drinking'});expect(r.status).toBe('insufficient_data');expect(r.limitations.join(' ')).toContain('ไม่สำเร็จ');expect(formatAssessmentText(r)).toContain('ยังไม่ยืนยัน');expect(r.stations).toEqual([])});
it('unknown lab station is not represented as a real station',async()=>{await expect(assessStation('ZZ99','general')).rejects.toThrow('ไม่พบ')});
