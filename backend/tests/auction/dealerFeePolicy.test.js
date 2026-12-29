import { describe, it, expect } from "@jest/globals";
import { DEFAULT_FEE_POLICY, normalizeFeePolicy, computeSuccessFee } from "../../services/auctionFeePolicy.js";
const time = Date.parse("2026-12-29T00:00:00Z");
const policy = { ...DEFAULT_FEE_POLICY, successFeeActive:true, successFeeMode:"above_reserve", successFeeEffectiveAt:"2026-12-01T00:00:00Z",successFeePercent:3,successFeePolicyVersion:1 };
describe("dealer fee policy",()=>{
  it("fee basis is only positive surplus above reserve",()=>{
    expect(computeSuccessFee(2500000,policy,2000000,time)).toBe(15000);
    expect(computeSuccessFee(2000000,{...policy,successFeeMinKes:5000},2000000,time)).toBe(0);
    expect(computeSuccessFee(1999999,policy,2000000,time)).toBe(0);
    expect(computeSuccessFee(2500000,policy,null,time)).toBe(0);
  });
  it("fixed fee, min and max and inactive/future rules",()=>{
    expect(computeSuccessFee(2500000,{...policy,successFeeMode:"fixed",successFeeFixedKes:8000},null,time)).toBe(8000);
    expect(computeSuccessFee(2500000,{...policy,successFeeMinKes:20000},2000000,time)).toBe(20000);
    expect(computeSuccessFee(2500000,{...policy,successFeeMaxKes:10000},2000000,time)).toBe(10000);
    expect(computeSuccessFee(2500000,{...policy,successFeeActive:false},2000000,time)).toBe(0);
    expect(computeSuccessFee(2500000,{...policy,successFeeEffectiveAt:"2027-01-01T00:00:00Z"},2000000,time)).toBe(0);
  });
  it("requires a fresh reason and expected version, does not trust caller-supplied version",()=>{
    const change={...policy,successFeePercent:4,feeChangeReason:"Approved rate revision"};
    expect(normalizeFeePolicy(change,policy).successFeePolicyVersion).toBe(2);
    expect(()=>normalizeFeePolicy({...change,feeChangeReason:""},policy)).toThrow(/reason/i);
    expect(()=>normalizeFeePolicy({...change,successFeePolicyVersion:0},policy)).toThrow(/changed/i);
    expect(()=>normalizeFeePolicy({...change,successFeePercent:25},policy)).toThrow(/percentage/i);
    expect(normalizeFeePolicy(policy,policy).successFeePolicyVersion).toBe(1);
  });
});
