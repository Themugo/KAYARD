import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const from=jest.fn(), rpc=jest.fn(), findById=jest.fn(), create=jest.fn(), notifyDealership=jest.fn(), sendNotification=jest.fn(), timeline=jest.fn();
jest.unstable_mockModule('../../utils/supabase.js',()=>({getSupabase:()=>({from,rpc})}));
jest.unstable_mockModule('../../db/index.js',()=>({findById,create,update:jest.fn(),remove:jest.fn(),findAll:jest.fn(),findOne:jest.fn(),updateMany:jest.fn(),count:jest.fn(),aggregate:jest.fn()}));
jest.unstable_mockModule('../../services/notification.service.js',()=>({sendNotification}));
jest.unstable_mockModule('../../services/dealershipNotifications.service.js',()=>({notifyDealership}));
jest.unstable_mockModule('../../services/leadTimelineService.js',()=>({addTimelineEvent:timeline,getLeadTimeline:jest.fn()}));
jest.unstable_mockModule('../../services/privateSellerAuctionEligibility.service.js',()=>({evaluateEligibilityBatch:jest.fn()}));
jest.unstable_mockModule('../../utils/logger.js',()=>({logInfo:jest.fn(),logError:jest.fn()}));
jest.unstable_mockModule('../../utils/io.js',()=>({getIO:jest.fn()}));
jest.unstable_mockModule('../../infrastructure/logging/index.js',()=>({logError:jest.fn()}));
jest.unstable_mockModule('../../services/chatAttachments.js',()=>({AttachmentError:class extends Error{},normalizeIncomingAttachments:jest.fn(),presentAttachments:jest.fn(),presentMessage:jest.fn(),findChatAttachment:jest.fn(),bareFolder:jest.fn(),parseMetadata:jest.fn(),CHAT_UPLOAD_FOLDER:'chat',CHAT_ATTACHMENT_MIME:[],ATTACHMENT_URL_TTL_SECONDS:60}));
jest.unstable_mockModule('../../services/sqlUploadStore.js',()=>({getUploadRecord:jest.fn()}));
jest.unstable_mockModule('../../services/chatOutbox.service.js',()=>({buildNewMessageEvent:jest.fn(),markChatOutboxResult:jest.fn()}));
jest.unstable_mockModule('cloudinary',()=>({v2:{}}));
const {startChat}=await import('../../controllers/chatController.js');
const {findOrCreateLeadFromChat}=await import('../../services/leadService.js');
const BUYER='buyer',SELLER='seller',CAR='car',THREAD='thread';
const response=()=>({statusCode:200,body:null,status(code){this.statusCode=code;return this},json(body){this.body=body;return this}});
let seller,car,chat,createdLead,existing;
beforeEach(()=>{
  jest.clearAllMocks();
  seller={id:SELLER,role:'dealer',status:'approved',access_state:'active'};
  car={id:CAR,dealer_id:SELLER,status:'available',approved:true,price:500000};
  chat={id:THREAD,participants:[BUYER,SELLER],car:CAR};
  existing=[]; createdLead=false;
  const query=table=>{
    const q={select:()=>q,eq:()=>q,contains:()=>q,maybeSingle:async()=>({data:table==='users'?seller:car,error:null}),
      in:async()=>({data:[{id:BUYER,name:'Buyer',role:'user'},seller],error:null}),
      then:(resolve)=>Promise.resolve({data:existing,error:null}).then(resolve)};
    return q;
  };
  from.mockImplementation(query);
  create.mockImplementation(async(table,data)=>{expect(table).toBe('chats');expect(data.car).toBe(CAR); existing=[chat];return {...chat};});
  findById.mockImplementation(async(table)=>table==='chats'?chat:table==='cars'?car:seller);
  rpc.mockImplementation(async(name,args)=>{
    expect(name).toBe('kayard_create_lead_atomic');
    expect(args).toMatchObject({p_buyer:BUYER,p_dealer:SELLER,p_vehicle:CAR,p_source:'chat',p_source_reference:THREAD});
    const fresh=!createdLead;createdLead=true;
    return {data:{lead:{id:'lead'},created:fresh},error:null};
  });
});
async function launch(recipient=SELLER,user=BUYER){const res=response();await startChat({user:{id:user},body:{recipientId:recipient,carId:CAR}},res);return res}
describe('explicit vehicle enquiry and existing lead service',()=>{
  it('reuses a vehicle thread and resolves the same atomic lead without notifying twice',async()=>{
    const first=await launch(); expect(first.statusCode).toBe(201); expect(first.body.chat.id).toBe(THREAD);
    const second=await launch(); expect(second.statusCode).toBe(201); expect(second.body.chat.id).toBe(THREAD);
    expect(create).toHaveBeenCalledTimes(1);expect(rpc).toHaveBeenCalledTimes(2);
    expect(notifyDealership).toHaveBeenCalledTimes(1);
    expect(notifyDealership).toHaveBeenCalledWith(SELLER,expect.objectContaining({permission:'canChatBuyers',data:expect.objectContaining({vehicleId:CAR,leadId:'lead'})}));
    expect(sendNotification).not.toHaveBeenCalled();
  });
  it('routes personal seller notification to the same conversation',async()=>{
    seller.role='user';
    expect((await launch()).statusCode).toBe(201);
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({userId:SELLER,link:'/?nav=dashboard&section=messages&thread=thread'}));
    expect(notifyDealership).not.toHaveBeenCalled();
  });
  it('refuses self enquiry, unrelated listing and blocked thread without writing a lead',async()=>{
    expect((await launch(SELLER,SELLER)).statusCode).toBe(400);
    car.dealer_id='other-seller'; expect((await launch()).statusCode).toBe(403);
    car.dealer_id=SELLER; existing=[{...chat,isBlocked:true}]; expect((await launch()).statusCode).toBe(423);
    expect(create).not.toHaveBeenCalled();expect(rpc).not.toHaveBeenCalled();
  });
  it('refuses to associate a thread with a seller who is not a participant',async()=>{
    chat.participants=[BUYER,'other']; await expect(findOrCreateLeadFromChat(THREAD)).rejects.toThrow('Invalid chat participants');
    expect(rpc).not.toHaveBeenCalled();
  });
});
