#!/bin/bash
# Rebuild disposable rehearsal_e from rehearsal_d, install hosted bodies, set hosted ledger accounts, run tests.
P="psql -h 127.0.0.1 -p 54329 -U postgres"
$P -Atqc "drop database if exists rehearsal_e" -c "create database rehearsal_e template rehearsal_d"
python3 install_hosted.py
$P -d rehearsal_e -Atq -c "delete from ledger_entries; delete from ledger_accounts; insert into ledger_accounts(code,name,type) values ('1000','Platform Cash / Settlement Account','asset'),('4000','Platform Commission Revenue','revenue'),('5000','Dealer Payout Expense / Clearing','expense'),('5100','Inspection Provider Payable','liability');"
$P -d rehearsal_e -f tests/d2_financial_tests.sql > tests/d2_results_run2.txt 2>&1
