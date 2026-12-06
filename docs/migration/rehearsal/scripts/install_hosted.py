import subprocess,glob,os
P=['psql','-h','127.0.0.1','-p','54329','-U','postgres','-d','rehearsal_e','-Atq']
sp={'kayad_mark_dealer_payout_atomic':'public','kayad_register_identity_atomic':'public','kayad_settle_purchase_payment_atomic':'public'}
out=[]
for f in sorted(glob.glob('bodies/*.body')):
    n=os.path.basename(f)[:-5]
    r=subprocess.run(P+['-c',f"select pg_get_function_arguments(p.oid)||'|'||pg_get_function_result(p.oid) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and proname='{n}'"],capture_output=True,text=True).stdout.strip()
    if not r: out.append((n,'SKIP (absent in ≤0922 baseline)'));continue
    args,res=r.split('|')
    body=open(f,'rb').read().decode()
    s=f"CREATE OR REPLACE FUNCTION public.{n}({args}) RETURNS {res} LANGUAGE plpgsql SECURITY DEFINER SET search_path={sp.get(n,'public, pg_temp')} AS $hosted${body}$hosted$;"
    p=subprocess.run(P+['-c',s],capture_output=True,text=True)
    out.append((n,'OK' if p.returncode==0 else 'ERR '+p.stderr[:200]))
for o in out: print(*o)
