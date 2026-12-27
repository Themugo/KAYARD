import {describe,expect,it,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import PublicContentEditor from '../../pages/admin/PublicContentEditor';
import {DEFAULT_PARTNERS} from '../../content/publicContentDefaults';
const {get,put,post}=vi.hoisted(()=>({get:vi.fn(),put:vi.fn(),post:vi.fn()}));
vi.mock('../../api/api',()=>({api:{get,put,post}}));
const logo='/api/public-content/partners/logo/'+'a'.repeat(64)+'.png';
describe('Partner editor integration using the canonical public-content draft and publish APIs',()=>{
 beforeEach(()=>{get.mockReset();put.mockReset();post.mockReset();vi.spyOn(window,'confirm').mockReturnValue(true);});
 it('adds a partner, edits name and order, uploads without publication, then saves and explicitly publishes',async()=>{
  let revision=0;let draft:any=null;let published:any=null;
  const status=()=>({hasDraft:!!draft,draftRevision:revision,isPublished:!!published,publishedRevision:published?revision:null,publishedAt:null,hasUnpublishedChanges:!!draft&&draft!==published,draft,published});
  const wrap=(data:any)=>({data:{success:true,data}});
  get.mockImplementation(async(url:string)=>url.includes('/logo/')?{data:new Blob([])}:wrap(status()));
  put.mockImplementation(async(_url:string,body:any)=>{draft=body.content;revision++;return wrap(status());});
  post.mockImplementation(async(url:string)=>{if(url.endsWith('/logo'))return wrap({url:logo});if(url.endsWith('/publish')){published=draft;return wrap(status());}return wrap(status());});
  const create=URL.createObjectURL;const revoke=URL.revokeObjectURL;
  URL.createObjectURL=vi.fn(()=> 'blob:fixture');URL.revokeObjectURL=vi.fn();
  try{
   render(<PublicContentEditor kind="partners" onClose={()=>{}}/>);
   await screen.findByText('Homepage partners');
   fireEvent.click(screen.getByRole('button',{name:'Add partner'}));
   fireEvent.change(screen.getByLabelText('Partner 1 name'),{target:{value:'Approved fixture'}});
   fireEvent.change(screen.getByLabelText('Display order'),{target:{value:'7'}});
   fireEvent.change(screen.getByLabelText('Website (optional)'),{target:{value:'https://example.com'}});
   fireEvent.change(screen.getByLabelText(/Partner logo/),{target:{files:[new File([new Uint8Array([137,80,78,71])],'fixture.png',{type:'image/png'})]}});
   await screen.findByText('Logo uploaded');
   fireEvent.click(screen.getByLabelText('Include in next publication'));
   expect(post).toHaveBeenCalledWith('/public-content/admin/partners/logo',expect.any(FormData));
   expect(published).toBeNull();
   fireEvent.click(screen.getByTestId('pce-save'));
   await waitFor(()=>expect(put).toHaveBeenCalledWith('/public-content/admin/partners/draft',expect.objectContaining({expectedRevision:0,content:expect.objectContaining({partners:[expect.objectContaining({name:'Approved fixture',order:7,logoUrl:logo,published:true})]})})));
   expect(published).toBeNull();
   await waitFor(()=>expect(screen.getByTestId('pce-publish')).not.toBeDisabled());
   fireEvent.click(screen.getByTestId('pce-publish'));
   await waitFor(()=>expect(post).toHaveBeenCalledWith('/public-content/admin/partners/publish',{expectedRevision:1}));
   await screen.findByText('Published. Visitors now see this version.');
   expect(published.partners[0].name).toBe('Approved fixture');
   expect(DEFAULT_PARTNERS.partners).toEqual([]);
  }finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke;}
 });
});
