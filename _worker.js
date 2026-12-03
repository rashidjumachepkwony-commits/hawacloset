// Hawa Closet Cloudflare Worker - Secure API Backend
// This replaces the localStorage/IndexedDB-based business suite
// with server-side persistence using Supabase Postgres.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
const supabase = createClient(supabaseUrl, supabaseAnonKey)

// In production, use a service-role key ONLY in the Worker,
// never expose it to the browser. The frontend uses the anon key
// which is restricted by RLS.

// --- API Routes ---

export async function fetch(request) {
  const url = new URL(request.url)
  const path = url.pathname

  // CORS headers
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  }

  // Handle OPTIONS preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  // Products API
  if (path === '/api/products' && request.method === 'GET') {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('featured', { ascending: false })

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { headers: { 'Content-Type': 'application/json', ...corsHeaders }, status: 500 }
      )
    }
    return new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    })
  }

  if (path === '/api/products' && request.method === 'POST') {
    // Auth check: require a valid session/token
    const authHeader = request.headers.get('Authorization') || ''
    // In production, validate the token here
    const body = await request.json()
    
    // Validate required fields
    if (!body.name || !body.category || body.price === undefined) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: name, category, price' }),
        { headers: { 'Content-Type': 'application/json', ...corsHeaders }, status: 400 }
      )
    }

    const { data, error } = await supabase
      .from('products')
      .insert({
        name: body.name,
        category: body.category,
        audience: body.audience || 'Women',
        price: body.price,
        old_price: body.oldPrice,
        discount: body.discount || 0,
        stock: body.stock || 0,
        sizes: body.sizes || ['S', 'M', 'L'],
        colours: body.colours || ['Black'],
        description: body.description || '',
        featured: body.featured || false,
        created_at: new Date().toISOString()
      })
      .select()
      .single()

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { headers: { 'Content-Type': 'application/json', ...corsHeaders }, status: 500 }
      )
    }
    return new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    })
  }

  // ... more routes would be added for orders, customers, campaigns, etc.

  // Default 404
  return new Response(
    JSON.stringify({ error: 'Not found' }),
    { headers: { 'Content-Type': 'application/json', ...corsHeaders }, status: 404 }
  )
}

// For local development if needed
export default {
  fetch
}