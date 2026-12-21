-- City update emails ("Applications are open", "New event"): every 5 minutes, at any time of day
select cron.schedule('send-city-updates', '*/5 * * * *', $$ select public.send_city_updates() $$);
