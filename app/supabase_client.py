import os
from supabase import create_client

def get_supabase():
    return create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])

def get_authenticated_supabase(access_token, refresh_token):
    client = get_supabase()
    client.auth.set_session(access_token, refresh_token)
    return client
