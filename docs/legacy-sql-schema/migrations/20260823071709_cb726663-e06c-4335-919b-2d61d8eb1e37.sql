update public.employees e
set location_id = 'f9974624-179c-4574-848c-0ddcd83fb292',
    dealer_id = coalesce(e.dealer_id, (select l.parent_id from public.locations l where l.id = 'f9974624-179c-4574-848c-0ddcd83fb292'))
where e.id = '4d1b1337-4967-4346-9a17-1b83f354c220' and e.location_id is null;