-- Local development rows (Electronic, Vinyl). Real data comes from the pipeline.
insert into public.styles (id, name) values
  (1, 'Techno'), (2, 'House'), (3, 'Ambient'), (4, 'Electro')
on conflict do nothing;

insert into public.releases
  (id, title, artists, year, country, labels, styles, format_descriptions, video_ids, video_titles, master_id)
values
  (1001, 'Spectrum EP', 'Example Artist', 1999, 'UK',
   '[{"name": "Example Records", "catno": "EX-001"}]', '{1,4}',
   array['12"', 'EP', '33 ⅓ RPM'], '{dQw4w9WgXcQ}', '{Spectrum}', 5001),
  (1002, 'Night Drive', 'Artist A & Artist B', 2004, 'DE',
   '[{"name": "Sample Label", "catno": "SL 12"}]', '{2}',
   array['12"', 'Reissue'], '{}', '{}', null),
  (1003, 'Slow Light', 'Ambient Person', null, 'US',
   '[]', '{3}', '{LP,Album}', '{9bZkp7q19f0}', '{Slow Light}', 5003)
on conflict do nothing;

insert into public.dump_meta (dump_date, max_release_id, row_count)
values ('2026-01-01', 1003, 3) on conflict do nothing;
