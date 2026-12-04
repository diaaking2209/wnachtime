import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://owdljlochjjqjydovuor.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im93ZGxqbG9jaGpqcWp5ZG92dW9yIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1MzAyNjAsImV4cCI6MjEwMjEwNjI2MH0.f2CGEWXa_E3pfA9rE5FzTNz5CeiTz4YNLClXqSJ1FAI'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
