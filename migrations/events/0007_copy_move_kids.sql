-- Copy MOVE KIDS 2026 into the central tables as a past event (read-only snapshot).
-- The originals stay as they are; running this twice adds nothing. Needs its own approval before it is applied.
INSERT INTO events (slug, status, registration_open, starts_at, content, poster_key, capacity, created_at, updated_at, updated_by)
VALUES ('move-kids-2026', 'archived', 0, '2026-12-13T06:30:00+07:00',
  json_object('title','MOVE KIDS','subtitle','NORX × SUPERSPORTS','kind','trail','date','2026-12-13','meetTime','06:00','startTime','06:30',
    'distanceKm',14,'elevationM',450,'route','วงรอบประมาณ 14 กม.','fee',0,'feeNote','','fit','','place','จุดจอดรถใกล้ปางช้างกะเหรี่ยงรวมมิตร',
    'area','เชียงราย','mapUrl','','description','','bring','','partner','SUPERSPORTS','hashtag','','cutoff','','schedule',json('[]')),
  NULL, NULL, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', 'copy-move-kids')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO event_registrations (request_key, event_id, reference, payload, source, created_at)
SELECT m.request_key, e.id, m.reference, m.payload, 'copy-move-kids', m.created_at
FROM move_kids_registrations m JOIN events e ON e.slug = 'move-kids-2026'
WHERE true
ON CONFLICT DO NOTHING;
