// @vitest-environment jsdom
import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParentIntake } from "./intake";
import { fixtureFormTime } from "@/lib/parent/form-test-clock";
import { SNAP_APPLICATION_NOTICE_VERSION } from "@/lib/parent/constants";
import { SNAP_EN_TEMPLATE_ID, SNAP_ES_TEMPLATE_ID } from "@/lib/parent/snap-form-source";

const navigation=vi.hoisted(()=>({push:vi.fn(),refresh:vi.fn()}));
vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));
const response = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
});
beforeEach(() => {
  vi.setSystemTime(fixtureFormTime);
  navigation.push.mockClear();navigation.refresh.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      response(
        url.endsWith("/account")
          ? {
              account: {
                email: "synthetic@example.test",
                preferences: { language: "en", contactPreference: "in_app" },
              },
            }
          : url.endsWith("/authorization-window") ? snapWindow(false) : { capabilities: [] },
      ),
    ),
  );
});

const snapWindow=(enabled=true)=>({authorization:{issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),snapApplication:{collectionEnabled:enabled,noticeVersion:enabled?SNAP_APPLICATION_NOTICE_VERSION:null}}});
function snapApi(gate:unknown=snapWindow(),post?:(init:RequestInit)=>unknown){
  const fetch=vi.fn(async(url:string,init?:RequestInit)=>{
    if(url.endsWith('/authorization-window'))return response(gate);
    if(url.endsWith('/account'))return response({account:{email:'synthetic@example.test',preferences:{language:'en',contactPreference:'in_app'}}});
    if(url.endsWith('/requests')&&init?.method==='POST')return post?post(init):response({request:{id:'11111111-1111-4111-8111-111111111111'}});
    return response({capabilities:[]});
  });vi.stubGlobal('fetch',fetch);return fetch;
}
function answerSnap(path:string,value:string){
  const input=document.querySelector(`[data-snap-path="${path}"]`);
  if(!input)throw new Error(`Missing application control: ${path}`);
  fireEvent.change(input,{target:{value}});
}
async function completeSnap(){
  await screen.findByLabelText('Your first name');
  answerSnap('applicant.firstName','Maria');answerSnap('applicant.lastName','Rivera');answerSnap('address.street','123 Synthetic Lane');
  answerSnap('address.city','Philadelphia');answerSnap('address.state','PA');answerSnap('zip','19104');answerSnap('county','Philadelphia');answerSnap('language','en');answerSnap('interpreter','no');
  fireEvent.change(screen.getByLabelText('Your date of birth'),{target:{value:'1988-04-15'}});
  fireEvent.change(screen.getByLabelText('Your sex, as requested on the form'),{target:{value:'female'}});
  fireEvent.change(screen.getByLabelText('Are you a student?'),{target:{value:'no'}});
  fireEvent.change(screen.getByLabelText('Are you applying for SNAP?'),{target:{value:'yes'}});
  fireEvent.change(screen.getByLabelText('Are you a U.S. citizen?'),{target:{value:'yes'}});
  answerSnap('income.hasIncome','no');
  for(const path of ['screening.lowCashAndIncome','screening.migrantOrSeasonal','screening.belowShelterCosts','history.fleeingOrProbation.answer','history.welfareFraud.answer','history.otherStateDisqualification.answer'])answerSnap(path,'no');
  answerSnap('expenseClaims.household','do_not_claim');answerSnap('expenseClaims.medical','not_applicable');
  const adult=screen.getByLabelText(/I’m 18 or older/) as HTMLInputElement;
  if(!adult.checked)fireEvent.click(adult);
}
const routingOwner = '55555555-5555-4555-8555-555555555555';
const routingSource = () => ({sourceRequestId:'44444444-4444-4444-8444-444444444444',sourceVersion:3,value:'19129',confirmedAt:new Date(Date.now()-86400000).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()});
function routingSnapApi(defaults = () => routingSource() as ReturnType<typeof routingSource> | null, post?: (init:RequestInit)=>unknown, owner = () => routingOwner) {
  const fetch = snapApi(undefined, post), original = fetch.getMockImplementation()!;
  fetch.mockImplementation(async(url:string,init?:RequestInit)=>url.endsWith('/intake-defaults')?response({ownerId:owner(),zip:defaults()}):url.endsWith('/account')?response({account:{id:owner(),email:'synthetic@example.test'}}):original(url,init));
  return fetch;
}
async function startSnap() {
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
  fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));
}
describe('full SNAP intake before background work',()=>{
  it('reuses an owned routing ZIP without filling or replacing the private applicant ZIP',async()=>{
    const source={sourceRequestId:'44444444-4444-4444-8444-444444444444',sourceVersion:3,value:'19129',confirmedAt:new Date(Date.now()-86400000).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()};
    const fetch=snapApi(),original=fetch.getMockImplementation()!;
    const ownerId='55555555-5555-4555-8555-555555555555';
    fetch.mockImplementation(async(url:string,init?:RequestInit)=>url.endsWith('/intake-defaults')?response({ownerId,zip:source}):url.endsWith('/account')?response({account:{id:ownerId,email:'synthetic@example.test'}}):original(url,init));
    render(<ParentIntake initialNeed="snap_new"/>);await screen.findByLabelText('Your first name');
    await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.endsWith('/intake-defaults'))).toBe(true));
    expect((document.querySelector('[data-snap-path="zip"]') as HTMLInputElement).value).toBe('');
    await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const posted=JSON.parse(fetch.mock.calls.find(([,init])=>init?.method==='POST')![1]!.body as string);
    expect(posted.intake.zip).toBe('19129');expect(posted.details.zip).toBe('19104');
    expect(posted.reusedZip).toEqual({sourceRequestId:source.sourceRequestId,sourceVersion:source.sourceVersion});
  });
  it('allows the known applicant ZIP for routing without retyping or changing private answers',async()=>{
    const fetch=routingSnapApi();render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();
    await screen.findByText(/We will use your saved ZIP/);
    fireEvent.click(screen.getByRole('button',{name:'Use applicant ZIP code for support routing'}));
    await startSnap();await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const body=JSON.parse(String(fetch.mock.calls.find(([,init])=>init?.method==='POST')![1]!.body));
    expect(body.intake.zip).toBe('19104');expect(body.details.zip).toBe('19104');expect(body).not.toHaveProperty('reusedZip');expect(body.expectedOwnerId).toBe(routingOwner);
  });
  it('refreshes saved routing once with the same private answers, owner, mandate and key',async()=>{
    let reads=0,posts=0;const attempts:RequestInit[]=[];
    const fetch=routingSnapApi(()=>({...routingSource(),value:++reads===1?'19129':'19103',sourceVersion:reads+2}),init=>{
      attempts.push(init);return ++posts===1?{ok:false,status:412,json:async()=>({error:'Saved routing information changed before this request was created.'})}:response({request:{id:'11111111-1111-4111-8111-111111111111'}});
    });render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();await screen.findByText(/We will use your saved ZIP/);await startSnap();
    await waitFor(()=>expect(navigation.push).toHaveBeenCalled());expect(attempts).toHaveLength(2);
    const first=JSON.parse(String(attempts[0].body)),second=JSON.parse(String(attempts[1].body));
    expect(second).toEqual({...first,intake:{...first.intake,zip:'19103'},reusedZip:{sourceRequestId:routingSource().sourceRequestId,sourceVersion:4}});
    expect(second.details.zip).toBe('19104');expect(attempts[1].headers).toEqual(attempts[0].headers);expect(fetch.mock.calls.filter(([url])=>url.endsWith('/intake-defaults'))).toHaveLength(2);
  });
  it('keeps the applicant ZIP available after the saved routing source is withdrawn',async()=>{
    let reads=0,posts=0;const attempts:RequestInit[]=[];
    routingSnapApi(()=>++reads===1?routingSource():null,init=>{
      attempts.push(init);return ++posts===1?{ok:false,status:412,json:async()=>({error:'Saved routing information changed before this request was created.'})}:response({request:{id:'11111111-1111-4111-8111-111111111111'}});
    });render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();await startSnap();
    await screen.findByText(/A current household ZIP code is needed/);expect(attempts).toHaveLength(1);
    expect((document.querySelector('[data-snap-path="zip"]') as HTMLInputElement).value).toBe('19104');
    fireEvent.click(screen.getByRole('button',{name:'Use applicant ZIP code for support routing'}));await startSnap();
    await waitFor(()=>expect(navigation.push).toHaveBeenCalled());const body=JSON.parse(String(attempts[1].body));
    expect(body.intake.zip).toBe('19104');expect(body.details).toEqual(JSON.parse(String(attempts[0].body)).details);expect(body).not.toHaveProperty('reusedZip');expect(body.expectedOwnerId).toBe(routingOwner);
  });
  it('clears the earlier family draft after a sign-in change even after choosing the applicant ZIP',async()=>{
    let owner=routingOwner;const fetch=routingSnapApi(undefined,undefined,()=>owner);
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();await screen.findByText(/We will use your saved ZIP/);
    fireEvent.click(screen.getByRole('button',{name:'Use applicant ZIP code for support routing'}));
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));owner='66666666-6666-4666-8666-666666666666';
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await screen.findByRole('heading',{name:'Your sign-in changed'});
    expect(screen.queryByLabelText('Your first name')).toBeNull();expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
  });
  it('keeps a manually entered private draft with its account when there is no saved routing ZIP',async()=>{
    let owner=routingOwner;const fetch=routingSnapApi(()=>null,undefined,()=>owner);
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));owner='66666666-6666-4666-8666-666666666666';
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await screen.findByRole('heading',{name:'Your sign-in changed'});
    expect(screen.queryByLabelText('Your first name')).toBeNull();expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
  });
  it('does not reopen the old form when an earlier account check completes after confirmed owner loss',async()=>{
    let accounts=0;let resolveAccount!:(value:unknown)=>void,resolveProfile!:(value:unknown)=>void;
    const fetch=snapApi(),normal=fetch.getMockImplementation()!;
    fetch.mockImplementation(async(url:string,init?:RequestInit)=>{
      if(url.endsWith('/account'))return ++accounts===1?response({account:{id:routingOwner,email:'synthetic@example.test'}}):await new Promise(done=>{resolveAccount=done;});
      if(url.endsWith('/intake-defaults'))return response({ownerId:routingOwner,zip:null});
      if(url.endsWith('/family-profile'))return await new Promise(done=>{resolveProfile=done;});
      return normal(url,init);
    });
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();await startSnap();await waitFor(()=>expect(accounts).toBe(2));
    await act(async()=>resolveProfile(response({ownerId:'66666666-6666-4666-8666-666666666666',revision:0,lastMutationKey:null,profile:null,
      collection:{collectionEnabled:true,noticeVersion:'family-profile-2026-11-17.v1',expiresAt:new Date(Date.now()+86400000).toISOString(),retentionDays:45}})));
    await screen.findByRole('heading',{name:'Your sign-in changed'});
    await act(async()=>resolveAccount(response({account:{id:routingOwner,email:'synthetic@example.test'}})));
    expect(screen.getByRole('heading',{name:'Your sign-in changed'})).toBeTruthy();expect(screen.queryByLabelText('Your first name')).toBeNull();
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
  });
  it('redacts an earlier private draft when the account changes between its owner check and rejected POST',async()=>{
    let owner=routingOwner;const fetch=routingSnapApi(undefined,init=>{
      expect(JSON.parse(String(init.body)).expectedOwnerId).toBe(routingOwner);owner='66666666-6666-4666-8666-666666666666';
      return {ok:false,status:403,json:async()=>({error:'This request is unavailable, or its permission has changed.'})};
    },()=>owner);
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();await startSnap();
    await screen.findByRole('heading',{name:'Your sign-in changed'});
    expect(screen.queryByLabelText('Your first name')).toBeNull();expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(1);
  });
  it('retains the exact possibly committed SNAP start after a same-owner403 and retries without a new key',async()=>{
    let count=0;const fetch=routingSnapApi(undefined,()=>++count===1?{ok:false,status:403,json:async()=>({error:'This request is unavailable, or its permission has changed.'})}:response({request:{id:'11111111-1111-4111-8111-111111111111'}}));
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();await startSnap();
    await screen.findByText(/The save result has not been confirmed/);expect((screen.getByRole('button',{name:'Back'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const posts=fetch.mock.calls.filter(([,init])=>init?.method==='POST');expect(posts).toHaveLength(2);
    expect(posts[1][1]!.body).toBe(posts[0][1]!.body);expect(posts[1][1]!.headers).toEqual(posts[0][1]!.headers);
  });
  it('shows only the two remaining steps when SNAP was already chosen',async()=>{
    snapApi();render(<ParentIntake initialNeed="snap_new"/>);await screen.findByLabelText('Your first name');
    expect(screen.getByRole('heading',{level:1,name:'Apply for SNAP'})).toBeTruthy();
    const progress=screen.getByRole('list',{name:'Support request steps'});
    expect(within(progress).getAllByRole('listitem')).toHaveLength(2);
    expect(progress.querySelector('[aria-current="step"]')?.textContent).toBe('1Application details');
    await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect(progress.querySelector('[aria-current="step"]')?.textContent).toBe('2Your permission');
    fireEvent.click(screen.getByRole('button',{name:'Back'}));
    expect((screen.getByLabelText('Your first name') as HTMLInputElement).value).toBe('Maria');
  });
  it('restores the full support steps when a direct SNAP visitor chooses another need',async()=>{
    snapApi();render(<ParentIntake initialNeed="snap_new"/>);await screen.findByLabelText('Your first name');
    fireEvent.click(screen.getByRole('button',{name:'Back'}));
    fireEvent.click(screen.getByRole('checkbox',{name:/Apply for SNAP/}));
    fireEvent.click(screen.getByRole('checkbox',{name:/Food for now/}));
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    const progress=screen.getByRole('list',{name:'Support request steps'});
    expect(within(progress).getAllByRole('listitem')).toHaveLength(3);
    expect(progress.querySelector('[aria-current="step"]')?.textContent).toBe('2Household details');
    expect(screen.queryByRole('heading',{level:1,name:'Apply for SNAP'})).toBeNull();
  });

  it.each(['expired','missing issuedAt'])('does not start support from an %s authorization quote',async kind=>{
    const gate=snapWindow();
    const fetch=snapApi(gate);render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
    if(kind==='expired')gate.authorization.expiresAt=new Date(Date.now()-1000).toISOString();else Reflect.deleteProperty(gate.authorization,'issuedAt');
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await screen.findByRole('alert');
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);expect(navigation.push).not.toHaveBeenCalled();
  });
  it.each(['authorization','fetch','body'] as const)('bounds a stalled start %s without silently starting another request',async kind=>{
    const fetch=snapApi();render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    fireEvent.click(screen.getByLabelText(/I authorize/));const original=fetch.getMockImplementation()!;
    fetch.mockImplementation(async(url:string,init?:RequestInit)=>{
      if(kind==='authorization'&&url.endsWith('/authorization-window'))return new Promise(()=>{});
      if(init?.method==='POST')return kind==='fetch'?new Promise(()=>{}):{ok:true,status:201,json:()=>new Promise(()=>{})};
      return original(url,init);
    });
    vi.useFakeTimers();fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await act(async()=>{});
    await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});
    expect(screen.getByRole('button',{name:'Start getting support'}).matches(':disabled')).toBe(false);expect(navigation.push).not.toHaveBeenCalled();
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(kind==='authorization'?0:1);
    if(kind!=='authorization')expect(screen.getByText(/Retry the same request before changing/)).toBeTruthy();
    vi.useRealTimers();
  });
  it('does not navigate from a late start reply after the intake closes',async()=>{
    let finish!:(value:unknown)=>void;snapApi(snapWindow(),()=>new Promise(resolve=>{finish=resolve;}));
    const view=render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await act(async()=>{});view.unmount();
    await act(async()=>{finish(response({request:{id:'11111111-1111-4111-8111-111111111111'}}));});expect(navigation.push).not.toHaveBeenCalled();expect(navigation.refresh).not.toHaveBeenCalled();
  });
  it.each([snapWindow(false),{}, {authorization:{snapApplication:{collectionEnabled:true,noticeVersion:'wrong'}}}])('collects no new private application fields unless the server proves this purpose %j',async gate=>{
    const fetch=snapApi(gate);render(<ParentIntake initialNeed="snap_new"/>);
    await screen.findByLabelText('Household ZIP code');
    expect(screen.queryByLabelText('Your first name')).toBeNull();expect(screen.queryByLabelText('Your date of birth')).toBeNull();
    expect(screen.getByRole('link',{name:'Open official SNAP help'})).toBeTruthy();
    expect(screen.getByRole('link',{name:'apply directly with Pennsylvania SNAP'}).getAttribute('href')).toBe('https://www.compass.dhs.pa.gov/intake/#/getstarted');
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
  });
  it('does not render private fields while the collection status is unresolved',async()=>{
    let resolveGate!:(value:unknown)=>void;const pendingGate=new Promise(resolve=>{resolveGate=resolve;});
    const fetch=snapApi();fetch.mockImplementation(async(url:string)=>url.endsWith('/authorization-window')?response(await pendingGate):response(url.endsWith('/account')?{account:{email:'synthetic@example.test'}}:{capabilities:[]}));
    render(<ParentIntake initialNeed="snap_new"/>);await screen.findByRole('status',{name:'Checking SNAP application availability'});
    expect(screen.queryByLabelText('Your first name')).toBeNull();
    expect(screen.queryByLabelText('Household ZIP code')).toBeNull();
    expect((screen.getByRole('button',{name:'Continue'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));expect(screen.queryByLabelText(/I authorize/)).toBeNull();resolveGate(snapWindow());
    await screen.findByLabelText('Your first name');
  });
  it('asks applicant names once and sends one atomic full-details start only after the bounded authorization',async()=>{
    const fetch=snapApi();render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();
    expect(screen.getAllByLabelText('Your first name')).toHaveLength(1);
    expect(screen.queryByLabelText('People in your household')).toBeNull();expect(screen.queryByLabelText('Household income before taxes ($)')).toBeNull();
    expect(screen.queryByLabelText(/Social Security number/)).toBeNull();expect(screen.queryByLabelText(/Signature/)).toBeNull();
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect(screen.queryByRole('checkbox',{name:/Pennsylvania SNAP/})).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(screen.getByLabelText(/I authorize/));fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));
    await waitFor(()=>expect(navigation.push).toHaveBeenCalledWith('/support/11111111-1111-4111-8111-111111111111'));
    const posts=fetch.mock.calls.filter(([,init])=>init?.method==='POST');expect(posts).toHaveLength(1);
    const body=JSON.parse(posts[0][1]!.body as string);
    expect(body.kind).toBe('snap_application');expect(body.noticeVersion).toBe(SNAP_APPLICATION_NOTICE_VERSION);expect(body.documentTemplateId).toBeUndefined();
    expect(body.details.applicant).toMatchObject({firstName:'Maria',lastName:'Rivera'});expect(body.details.household[0]).toMatchObject({firstName:'Maria',lastName:'Rivera',relationship:'SELF'});
    expect(body.intake.householdSize).toBe(1);expect(body.intake.incomeAmount).toBeNull();expect(body.details.income.hasIncome).toBe(false);
    expect(body.details.phone).toBeUndefined();expect(body.mandate.accepted).toBe(true);expect(body.mandate.recipientIds).toEqual(['snap-pa']);
  });
  it('keeps unknown required answers unknown and does not queue incomplete full-detail work',async()=>{
    const fetch=snapApi();render(<ParentIntake initialNeed="snap_new"/>);await screen.findByLabelText('Your first name');
    fireEvent.click(screen.getByLabelText(/I’m 18 or older/));
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));await screen.findByRole('alert');
    expect((screen.getByLabelText('Are you a student?') as HTMLSelectElement).value).toBe('');
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
  });
  it('preserves full SNAP answers when going back without duplicate aggregate questions',async()=>{
    snapApi();render(<ParentIntake initialNeed="snap_new"/>);await screen.findByLabelText('Your first name');
    answerSnap('applicant.firstName','Maria');answerSnap('zip','19104');fireEvent.click(screen.getByRole('button',{name:'Back'}));
    expect(screen.queryByRole('checkbox',{name:'Electric bill'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect((screen.getByLabelText('Your first name') as HTMLInputElement).value).toBe('Maria');
    expect((screen.getByLabelText('ZIP code') as HTMLInputElement).value).toBe('19104');expect(screen.queryByLabelText('PECO')).toBeNull();
    expect(screen.queryByLabelText('Household income before taxes ($)')).toBeNull();
  });
  it('keeps explicit document language separate from contact language and retains it with filled answers on Back',async()=>{
    const fetch=snapApi();render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();
    expect(screen.getByText('Only in My support',{selector:'p'})).toBeTruthy();
    const selector=screen.getByLabelText('Official SNAP document language') as HTMLSelectElement;
    expect(selector.value).toBe(SNAP_EN_TEMPLATE_ID);fireEvent.change(selector,{target:{value:SNAP_ES_TEMPLATE_ID}});
    expect((document.querySelector('[data-snap-path="language"]') as HTMLSelectElement).value).toBe('en');
    fireEvent.click(screen.getByRole('button',{name:'Back'}));fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect((screen.getByLabelText('Official SNAP document language') as HTMLSelectElement).value).toBe(SNAP_ES_TEMPLATE_ID);
    expect((screen.getByLabelText('Your first name') as HTMLInputElement).value).toBe('Maria');
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));
    await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const body=JSON.parse(fetch.mock.calls.find(([,init])=>init?.method==='POST')![1]!.body as string);
    expect(body.documentTemplateId).toBe(SNAP_ES_TEMPLATE_ID);expect(body.details.language).toBe('en');
  });
  it('retries an uncertain atomic start with the identical payload and key',async()=>{
    let posts=0;const fetch=snapApi(snapWindow(),()=>{if(++posts===1)throw new Error('response lost');return response({request:{id:'11111111-1111-4111-8111-111111111111'}});});
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.change(screen.getByLabelText('Official SNAP document language'),{target:{value:SNAP_ES_TEMPLATE_ID}});fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await screen.findByText(/Retry the same request before changing/);
    expect((screen.getByRole('button',{name:'Back'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const attempts=fetch.mock.calls.filter(([,init])=>init?.method==='POST').map(([,init])=>init!);
    expect(attempts).toHaveLength(2);expect(attempts[0].body).toBe(attempts[1].body);expect(attempts[0].headers).toEqual(attempts[1].headers);expect(JSON.parse(attempts[0].body as string).documentTemplateId).toBe(SNAP_ES_TEMPLATE_ID);
  });
  it('rechecks collection permission before the first write and does not substitute a generic request when it closes',async()=>{
    let windows=0;const fetch=snapApi();fetch.mockImplementation(async(url:string,init?:RequestInit)=>{
      if(url.endsWith('/authorization-window'))return response(snapWindow(++windows===1));
      if(url.endsWith('/account'))return response({account:{email:'synthetic@example.test'}});
      if(init?.method==='POST')throw new Error('No POST is authorized after closure');
      return response({capabilities:[]});
    });
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));
    await screen.findByText(/Private SNAP application collection is currently unavailable/);
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
    expect(navigation.push).not.toHaveBeenCalled();
  });
  it('returns to full SNAP questions before any write when collection opens at final authorization',async()=>{
    let windows=0;const fetch=snapApi();fetch.mockImplementation(async(url:string,init?:RequestInit)=>{
      if(url.endsWith('/authorization-window'))return response(snapWindow(++windows>1));
      if(url.endsWith('/account'))return response({account:{email:'synthetic@example.test'}});
      if(init?.method==='POST')return response({request:{id:'11111111-1111-4111-8111-111111111111'}});
      return response({capabilities:[]});
    });
    render(<ParentIntake initialNeed="snap_new"/>);
    fireEvent.change(await screen.findByLabelText('Household ZIP code'),{target:{value:'19104'}});
    fireEvent.click(screen.getByLabelText(/I’m 18 or older/));fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    fireEvent.click(screen.getByLabelText(/I authorize/));fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));
    await screen.findByLabelText('Your first name');
    expect(fetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
    expect(screen.queryByLabelText(/I authorize/)).toBeNull();expect(navigation.push).not.toHaveBeenCalled();
    await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect((screen.getByLabelText(/I authorize/) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText(/I authorize/));fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));
    await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const posts=fetch.mock.calls.filter(([,init])=>init?.method==='POST');expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1]!.body as string).kind).toBe('snap_application');
  });
  it('keeps private fields closed when availability cannot be checked',async()=>{
    const fetch=snapApi();fetch.mockImplementation(async(url:string)=>{
      if(url.endsWith('/authorization-window'))throw new Error('unavailable');
      return response(url.endsWith('/account')?{account:{email:'synthetic@example.test'}}:{capabilities:[]});
    });
    render(<ParentIntake initialNeed="snap_new"/>);await screen.findByRole('button',{name:'Check application availability again'});
    expect(screen.queryByLabelText('Your first name')).toBeNull();expect(screen.queryByLabelText('Your date of birth')).toBeNull();
  });
  it.each(['unreadable','missing id','invalid id'])('keeps an uncertain successful start frozen when the response has %s',async problem=>{
    let posts=0;const fetch=snapApi(snapWindow(),()=>{
      if(++posts>1)return response({request:{id:'11111111-1111-4111-8111-111111111111'}});
      return problem==='unreadable'?{ok:true,status:201,json:async()=>{throw new Error('truncated JSON');}}:response({request:problem==='missing id'?{}:{id:'not-a-request'}});
    });
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await screen.findByText(/Retry the same request before changing/);
    expect((screen.getByRole('button',{name:'Back'}) as HTMLButtonElement).disabled).toBe(true);expect(navigation.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await waitFor(()=>expect(navigation.push).toHaveBeenCalled());
    const attempts=fetch.mock.calls.filter(([,init])=>init?.method==='POST').map(([,init])=>init!);
    expect(attempts[0].body).toBe(attempts[1].body);expect(attempts[0].headers).toEqual(attempts[1].headers);
  });
  it.each([401,403])('closes private entry immediately after a start is denied with %s, even if cached collection was open',async status=>{
    snapApi(snapWindow(),()=>({ok:false,status,json:async()=>({ok:false,error:'Permission changed.'})}));
    render(<ParentIntake initialNeed="snap_new"/>);await completeSnap();fireEvent.click(screen.getByRole('button',{name:'Continue'}));fireEvent.click(screen.getByLabelText(/I authorize/));
    fireEvent.click(screen.getByRole('button',{name:'Start getting support'}));await screen.findByText(/The save result has not been confirmed/);
    expect((screen.getByRole('button',{name:'Back'}) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText('Your first name')).toBeNull();expect(screen.queryByLabelText('Your date of birth')).toBeNull();
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("current program consent", () => {
  const quote = (issuedAt: string) => ({ authorization: { ...snapWindow(false).authorization, issuedAt,
    expiresAt: new Date(Date.parse(issuedAt) + 86400000).toISOString() } });
  const reviewed = "2026-12-23T13:00:00Z";
  async function continueToPrograms(need: string) {
    render(<ParentIntake initialNeed={need}/>);
    fireEvent.change(await screen.findByLabelText("Household ZIP code"), { target: { value: "19104" } });
    fireEvent.click(screen.getByLabelText(/I’m 18 or older/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  }
  it.each(["snap_renewal", "snap_pending", "snap_problem", "wic_continuing"])(
    "limits %s recipients in both the review and actual start to verified programs", async (need) => {
      const api = snapApi(quote(reviewed));
      await continueToPrograms(need);
      expect(screen.queryByRole("checkbox", { name: /UESF/ })).toBeNull();
      fireEvent.click(screen.getByLabelText(/I authorize/));
      fireEvent.click(screen.getByRole("button", { name: "Start getting support" }));
      await waitFor(() => expect(navigation.push).toHaveBeenCalledOnce());
      const post = api.mock.calls.find(([, init]) => init?.method === "POST")![1]!;
      expect(JSON.parse(String(post.body)).mandate.recipientIds).toEqual([need.startsWith("snap") ? "snap-pa" : "wic-pa"]);
    });
  it("keeps the historical review visible before it expired", async () => {
    snapApi(quote(fixtureFormTime));
    await continueToPrograms("snap_pending");
    expect(screen.getByRole("checkbox", { name: /UESF/ })).toBeTruthy();
  });
  it("offers direct help without seeking permission when all source reviews have expired", async () => {
    const api = snapApi(quote("2027-01-25T00:00:00Z"));
    await continueToPrograms("snap_pending");
    expect(screen.queryByLabelText(/I authorize/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Start getting support" })).toBeNull();
    expect(screen.getByRole("link", { name: "Get help without an account" }).getAttribute("href")).toBe("/support/help");
    expect(api.mock.calls.every(([, init]) => init?.method !== "POST")).toBe(true);
  });
  it("requires review if the recipient list changed before the final permission check", async () => {
    const gate = quote(fixtureFormTime);
    const api = snapApi(gate);
    await continueToPrograms("snap_pending");
    fireEvent.click(screen.getByLabelText(/I authorize/));
    gate.authorization = quote(reviewed).authorization;
    fireEvent.click(screen.getByRole("button", { name: "Start getting support" }));
    expect((await screen.findByRole("alert")).textContent).toContain("programs");
    expect(api.mock.calls.every(([, init]) => init?.method !== "POST")).toBe(true);
    expect(screen.queryByLabelText(/I authorize/)).toBeNull();
  });
});

describe("one coherent upfront support intake", () => {
  it.each(['wic_new','wic_continuing'])('keeps private WIC questions closed for %s while retaining official access',async need=>{
    render(<ParentIntake initialNeed={need}/>);await screen.findByLabelText('Household ZIP code');
    expect(screen.queryByLabelText('Any children under five?')).toBeNull();expect(screen.queryByLabelText('Pregnant or postpartum?')).toBeNull();
    expect(screen.getByText(/Private WIC questions are not available/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Household ZIP code'),{target:{value:'19104'}});fireEvent.click(screen.getByLabelText(/I’m 18 or older/));fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect(screen.getAllByRole('link',{name:'Open official program'}).some(link=>link.getAttribute('href')?.includes('wic'))).toBe(true);
  });
  it.each(['snap_pending','wic_continuing'])('does not advertise unrelated submit or follow-up capability for %s',async need=>{
    const original=globalThis.fetch;
    vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>url.endsWith('/capabilities')?response({capabilities:[{programId:need.startsWith('snap')?'snap-pa':'wic-pa',enabled:true,actions:['submit','follow_up']}]}):original(url,init)));
    render(<ParentIntake initialNeed={need}/>);fireEvent.change(await screen.findByLabelText('Household ZIP code'),{target:{value:'19104'}});fireEvent.click(screen.getByLabelText(/I’m 18 or older/));fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect(screen.queryByText('Permitted actions available')).toBeNull();expect(screen.getAllByText('Prepare only · nothing sent').length).toBeGreaterThan(0);
  });
  it("starts with only the minimum fields and asks for a support category after a blank description", async () => {
    render(<ParentIntake initialNeed="food" simpleStart />);
    expect(screen.getByRole("link", { name: "Find urgent food or utility help" }).getAttribute("href")).toBe("/support/help#urgent");
    expect(screen.queryByText("I already know which program I need")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
    fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: "19129" } });
    fireEvent.click(screen.getByRole("button", { name: "Find support" }));
    await screen.findByRole("heading", { name: "What kind of help do you need?" });
    expect(screen.getByLabelText("Philadelphia ZIP code")).toHaveProperty("value", "19129");
    expect(vi.mocked(fetch).mock.calls.every(([, init]) => !init?.method && !init?.body)).toBe(true);
  });
  it("still requires an explicit choice in the combined support form", async () => {
    render(<ParentIntake />);
    await screen.findByRole("checkbox", { name: /Apply for SNAP/ });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Choose at least one kind of support",
    );
    expect(
      screen.getByText(/This does not start a SNAP application/),
    ).toBeTruthy();
  });
  it.each(["food_now", "snap_new", "snap_renewal", "snap_pending", "snap_problem", "wic_new", "wic_continuing"])(
    "preselects only the explicitly chosen %s service", async (need) => {
      render(<ParentIntake initialNeed={need} />);
      await screen.findByRole("heading", { name: "Your household details, in one place" });
      expect(screen.queryByRole("checkbox", { name: /Food for now/ })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      const selected = screen.getAllByRole("checkbox").filter(input => (input as HTMLInputElement).checked);
      expect(selected).toHaveLength(1);
      expect(selected[0].closest("label")?.textContent).toContain({
        food_now: "Food for now", snap_new: "Apply for SNAP", snap_renewal: "Renew SNAP", snap_pending: "Check a SNAP application", snap_problem: "Help with SNAP benefits", wic_new: "Apply for WIC", wic_continuing: "Continue WIC support",
      }[need]);
    },
  );
  it("collects available SNAP household and income facts together before permission, preserving answers on back", async () => {
    render(<ParentIntake initialNeed="snap_new" />);
    await screen.findByLabelText("Household ZIP code");
    expect(
      screen.getByRole("heading", {
        name: "Your household details, in one place",
      }),
    ).toBeTruthy();
    const size = screen.getByLabelText("People in your household");
    const income = screen.getByLabelText("Household income before taxes ($)");
    expect(size.closest("details")).toBeNull();
    expect(income.closest("details")).toBeNull();
    fireEvent.change(screen.getByLabelText("Household ZIP code"), {
      target: { value: "19104" },
    });
    fireEvent.change(size, { target: { value: "4" } });
    fireEvent.change(income, { target: { value: "0" } });
    fireEvent.change(
      screen.getByLabelText("How often is that amount received?"),
      { target: { value: "monthly" } },
    );
    fireEvent.click(screen.getByLabelText(/I’m 18 or older/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      screen.getByRole("checkbox", { name: /Pennsylvania SNAP/ }),
    ).toBeTruthy();
    expect(screen.getByText(/Applications are not connected yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(
      (screen.getByLabelText("People in your household") as HTMLInputElement)
        .value,
    ).toBe("4");
    expect(
      (
        screen.getByLabelText(
          "Household income before taxes ($)",
        ) as HTMLInputElement
      ).value,
    ).toBe("0");
    expect(screen.queryByLabelText(/Social Security/)).toBeNull();
    expect(screen.getByText(/Names, addresses, dates of birth/)).toBeTruthy();
  });
  it("does not carry an unsubmitted SNAP draft into a different food service", async () => {
    const view = render(<ParentIntake initialNeed="snap_new" />);
    fireEvent.change(await screen.findByLabelText("Household ZIP code"), { target: { value: "19104" } });
    fireEvent.change(screen.getByLabelText("Household income before taxes ($)"), { target: { value: "680" } });
    view.rerender(<ParentIntake initialNeed="food_now" />);
    expect((await screen.findByLabelText("Household ZIP code") as HTMLInputElement).value).toBe("");
    expect(screen.queryByLabelText("Household income before taxes ($)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByRole("checkbox", { name: /Food for now/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: /Apply for SNAP/ }) as HTMLInputElement).checked).toBe(false);
  });
  it("can add food-now support through Back without losing the explicit SNAP choice or household draft", async () => {
    render(<ParentIntake initialNeed="snap_new" />);
    fireEvent.change(await screen.findByLabelText("Household ZIP code"), { target: { value: "19104" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Food for now/ }));
    expect((screen.getByRole("checkbox", { name: /Apply for SNAP/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect((screen.getByLabelText("Household ZIP code") as HTMLInputElement).value).toBe("19104");
    expect(screen.getByLabelText("Household income before taxes ($)")).toBeTruthy();
  });
  it("does not collect income or health information just to find food today", async () => {
    render(<ParentIntake initialNeed="food_now" />);
    await screen.findByLabelText("Household ZIP code");
    expect(
      screen.queryByLabelText("Household income before taxes ($)"),
    ).toBeNull();
    expect(screen.queryByLabelText("Pregnant or postpartum?")).toBeNull();
    expect(screen.getByLabelText("Household ZIP code")).toBeTruthy();
  });
  it.each(["electricity", "gas", "water"])("routes an explicit %s need without silently opening private CAP preparation", async (initialNeed) => {
    render(<ParentIntake initialNeed={initialNeed} />);
    await screen.findByLabelText("Household ZIP code");
    expect(screen.getByRole("group", { name: "Utility routing" })).toBeTruthy();
    expect(screen.getByLabelText("Shutoff date, if on a notice")).toBeTruthy();
    expect(screen.queryByLabelText("PECO account number")).toBeNull();
    expect(screen.queryByLabelText("Applicant first name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    const selected = initialNeed === "electricity" ? /Electric bill/ : initialNeed === "gas" ? /Gas bill/ : /Water bill/;
    expect((screen.getByRole("checkbox", { name: selected }) as HTMLInputElement).checked).toBe(true);
  });
  it("offers utility choices without inferring the bill type from the utilities entry", async () => {
    render(<ParentIntake initialNeed="utilities"/>);
    await screen.findByRole("heading", { name: "What would help your household?" });
    for (const control of screen.getAllByRole("checkbox", { name: /Electric bill|Gas bill|Water bill/ })) expect((control as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText("PECO account number")).toBeNull();
  });
});
