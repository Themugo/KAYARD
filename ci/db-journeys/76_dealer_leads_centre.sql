BEGIN;
DO $$
DECLARE d uuid; otherd uuid; b uuid; b2 uuid; v uuid; target uuid; member_id uuid; other_member uuid; first_version bigint; current_version bigint; p jsonb; edited jsonb; before_count bigint;
BEGIN
 SELECT id INTO STRICT d FROM users WHERE role='dealer' AND status='approved' LIMIT 1;
 SELECT id INTO STRICT otherd FROM users WHERE role='dealer' AND status='approved' AND id<>d LIMIT 1;
 SELECT id INTO STRICT b FROM users WHERE role='user' AND status='approved' LIMIT 1;
 SELECT id INTO STRICT b2 FROM users WHERE role='user' AND status='approved' AND id<>b LIMIT 1;
 INSERT INTO cars(title,brand,model,year,price,dealer_id,status,slug)
 VALUES('Phase 3A Journey Prado','Toyota','Prado',2020,3000000,d,'available','phase3a-'||gen_random_uuid()) RETURNING id INTO v;
 INSERT INTO dealer_teams(dealer,member,role,permissions,status,invite_email,invited_by,employment_status)
 VALUES(d,b2,'sales_agent','{"canChatBuyers":true}','active','phase3a-'||gen_random_uuid()||'@example.test',d,'active')
 ON CONFLICT DO NOTHING;
 UPDATE dealer_teams SET status='active', permissions='{"canChatBuyers":true}'::jsonb, employment_status='active' WHERE dealer=d AND member=b2 AND status<>'removed';
 SELECT id INTO STRICT member_id FROM dealer_teams WHERE dealer=d AND member=b2 AND status='active' AND permissions->'canChatBuyers'='true'::jsonb;
 INSERT INTO dealer_teams(dealer,member,role,permissions,status,invite_email,invited_by,employment_status)
 VALUES(otherd,b2,'sales_agent','{"canChatBuyers":true}','active','phase3a-'||gen_random_uuid()||'@example.test',otherd,'active')
 ON CONFLICT DO NOTHING;
 UPDATE dealer_teams SET status='active', permissions='{"canChatBuyers":true}'::jsonb, employment_status='active' WHERE dealer=otherd AND member=b2 AND status<>'removed';
 SELECT id INTO STRICT other_member FROM dealer_teams WHERE dealer=otherd AND member=b2 AND status='active' AND permissions->'canChatBuyers'='true'::jsonb;
 INSERT INTO leads(dealer,buyer,vehicle,source,source_reference,stage,created_at,last_activity_at)
 SELECT d,b,v,'phase3a-test','test-'||gen_random_uuid(),'new',now()-i*interval '1 second',now()-i*interval '1 second' FROM generate_series(1,650) i;
 INSERT INTO leads(dealer,buyer,source,source_reference,stage) VALUES(otherd,b,'phase3a-test','test-'||gen_random_uuid(),'new');
 p:=kayard_dealer_leads_page(d,null,'phase3a-test','Journey Prado',null,null,null,'newest',7,100);
 IF (p#>>'{pagination,total}')::int<>650 OR jsonb_array_length(p->'items')<>50 THEN RAISE EXCEPTION 'Page count/cap incorrect: %',p->'pagination'; END IF;
 IF EXISTS(select 1 from jsonb_array_elements(p->'items') x where x#>>'{vehicle,id}'<>v::text) THEN RAISE EXCEPTION 'Cross-tenant record'; END IF;
 IF (p#>>'{stats,new}')::int<650 THEN RAISE EXCEPTION 'Global count truncated'; END IF;
 RAISE NOTICE 'PASS 650 leads, global counts, search, tenant scoping and seventh page';
 p:=kayard_dealer_leads_page(d,null,'phase3a-test',null,null,null,null,'oldest',1,10);
 target:=(p#>>'{items,0,id}')::uuid; first_version:=(p#>>'{items,0,lead_revision}')::bigint;
 BEGIN PERFORM kayard_dealer_lead_edit(otherd,target,b,first_version,'{"stage":"contacted"}'); RAISE EXCEPTION 'LEAK'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'LEAD_NOT_FOUND' THEN RAISE; END IF; END;
 BEGIN PERFORM kayard_dealer_lead_edit(d,target,b,first_version,jsonb_build_object('assigned_membership_id',other_member)); RAISE EXCEPTION 'LEAK'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'LEAD_ASSIGNEE_INVALID' THEN RAISE; END IF; END;
 edited:=kayard_dealer_lead_edit(d,target,b2,first_version,jsonb_build_object('stage','contacted','assigned_membership_id',member_id,'follow_up_at',now()-interval '1 hour'));
 current_version:=(edited->>'lead_revision')::bigint;
 IF edited->>'stage'<>'contacted' OR edited->>'assigned_membership_id'<>member_id::text THEN RAISE EXCEPTION 'Edit not persisted'; END IF;
 IF NOT EXISTS(select 1 from lead_activities where lead=target and actor=b2 and type='assignment_changed') THEN RAISE EXCEPTION 'Missing actor audit'; END IF;
 BEGIN PERFORM kayard_dealer_lead_edit(d,target,b,first_version,'{"stage":"negotiating"}'); RAISE EXCEPTION 'STALE WRITE'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'LEAD_CONFLICT' THEN RAISE; END IF; END;
 BEGIN PERFORM kayard_dealer_lead_edit(d,target,b,current_version,'{"stage":"sold"}'); RAISE EXCEPTION 'MANUAL SALE'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'LEAD_STAGE_FORBIDDEN' THEN RAISE; END IF; END;
 BEGIN PERFORM kayard_dealer_lead_edit(d,target,b,current_version,'{"stage":"lost"}'); RAISE EXCEPTION 'MISSING REASON'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'LEAD_REASON_REQUIRED' THEN RAISE; END IF; END;
 p:=kayard_dealer_leads_page(d,null,'phase3a-test',null,null,null,'due','activity',1,25);
 IF (p#>>'{pagination,total}')::int<>1 OR p#>>'{items,0,id}'<>target::text THEN RAISE EXCEPTION 'Due filter incorrect'; END IF;
 edited:=kayard_dealer_lead_edit(d,target,b2,current_version,'{"stage":"lost","closure_reason":"Buyer declined"}');
 IF edited->>'closure_reason'<>'Buyer declined' OR edited->>'follow_up_at' IS NOT NULL OR (SELECT status FROM cars WHERE id=v)<>'available' THEN RAISE EXCEPTION 'Closure not preserved or vehicle changed'; END IF;
 IF EXISTS(select 1 from escrows where car=v) OR EXISTS(select 1 from payments where car_id=v) THEN RAISE EXCEPTION 'CRM changed transactions'; END IF;
 IF has_function_privilege('authenticated','kayard_dealer_lead_edit(uuid,uuid,uuid,bigint,jsonb)','execute') OR has_function_privilege('anon','kayard_dealer_leads_page(uuid,text,text,text,date,date,text,text,integer,integer)','execute') THEN RAISE EXCEPTION 'RPC publicly executable'; END IF;
 RAISE NOTICE 'PASS assignment isolation, real actor audit, follow-up filtering, stale write rejection, transaction gate, closure history and RPC grants';
END $$;
ROLLBACK;
