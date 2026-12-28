-- Phase 7 (community categorization) taxonomy seed.
-- Apply after migrations 0031 and 0032.
-- Safe to run more than once.

-- ------------------------------------------------------- 12 primary categories

insert into public.community_categories
  (slug, name, description, icon, sort_order, is_active)
values
  ('professional', 'Professional & Career',
   'Communities focused on professional networking, career development, industry connections, mentorship, and employment opportunities.',
   'briefcase', 10, true),
  ('business', 'Business & Entrepreneurship',
   'Communities focused on business development, entrepreneurship, investments, innovation, and business partnerships.',
   'rocket', 20, true),
  ('students', 'Education & Students',
   'Communities for students, graduates, researchers, academic professionals, and people pursuing educational opportunities.',
   'graduation-cap', 30, true),
  ('culture-heritage', 'Culture & Heritage',
   'Communities dedicated to preserving and celebrating Kenyan culture, heritage, languages, and traditions.',
   'landmark', 40, true),
  ('social-cultural', 'Social & Networking',
   'Communities focused on meeting people, building friendships, networking, and social engagement.',
   'users', 50, true),
  ('sports', 'Sports & Fitness',
   'Communities for sports enthusiasts, athletes, fitness professionals, and people interested in healthy lifestyles.',
   'dumbbell', 60, true),
  ('travel', 'Travel & Adventure',
   'Communities for travel enthusiasts, explorers, tourism professionals, and people interested in discovering new destinations.',
   'plane', 70, true),
  ('community-support', 'Community Support & Volunteering',
   'Communities dedicated to helping others, social development, charitable activities, and community initiatives.',
   'heart-handshake', 80, true),
  ('family-relationships', 'Family & Relationships',
   'Communities focused on family relationships, parenting, family development, and family-oriented activities.',
   'heart', 90, true),
  ('arts-creativity', 'Arts & Creativity',
   'Communities for creative individuals and people interested in artistic expression, entertainment, and creative industries.',
   'palette', 100, true),
  ('faith', 'Faith & Fellowship',
   'Communities focused on faith, spiritual development, fellowship, religious activities, and faith-based support.',
   'church', 110, true),
  ('technology', 'Technology & Innovation',
   'Communities focused on technology, digital innovation, technical education, and emerging technologies.',
   'cpu', 120, true)
on conflict (slug) do update
set name = excluded.name,
    description = excluded.description,
    icon = excluded.icon,
    sort_order = excluded.sort_order,
    is_active = true,
    updated_at = now();

-- Keep old catalogue entries that are not part of the 12 primary categories.
-- Existing communities still point at them; deactivation only hides them from
-- new selections.
update public.community_categories
set is_active = false, updated_at = now()
where slug not in (
  'professional', 'business', 'students', 'culture-heritage', 'social-cultural',
  'sports', 'travel', 'community-support', 'family-relationships',
  'arts-creativity', 'faith', 'technology'
);

-- ------------------------------------------------------------- subcategories

insert into public.community_subcategories (category_id, name, slug, sort_order)
select c.id, v.name, v.slug, v.sort_order
from (
  values
    -- 1. Professional & Career
    ('professional', 'Information Technology', 'information-technology', 10),
    ('professional', 'Software Development', 'software-development', 20),
    ('professional', 'Cybersecurity', 'cybersecurity', 30),
    ('professional', 'Artificial Intelligence', 'artificial-intelligence', 40),
    ('professional', 'Engineering', 'engineering', 50),
    ('professional', 'Healthcare', 'healthcare', 60),
    ('professional', 'Nursing', 'nursing', 70),
    ('professional', 'Education', 'education', 80),
    ('professional', 'Finance and Accounting', 'finance-accounting', 90),
    ('professional', 'Business Management', 'business-management', 100),
    ('professional', 'Law', 'law', 110),
    ('professional', 'Architecture', 'architecture', 120),
    ('professional', 'Human Resources', 'human-resources', 130),
    ('professional', 'Marketing', 'marketing', 140),
    ('professional', 'Career Development', 'career-development', 150),
    ('professional', 'Job Opportunities', 'job-opportunities', 160),
    ('professional', 'Professional Mentorship', 'professional-mentorship', 170),
    ('professional', 'Remote Work', 'remote-work', 180),
    ('professional', 'Entrepreneurship Careers', 'entrepreneurship-careers', 190),

    -- 2. Business & Entrepreneurship
    ('business', 'Startups', 'startups', 10),
    ('business', 'Small Businesses', 'small-businesses', 20),
    ('business', 'Business Networking', 'business-networking', 30),
    ('business', 'Investment Opportunities', 'investment-opportunities', 40),
    ('business', 'Real Estate', 'real-estate', 50),
    ('business', 'Import and Export', 'import-export', 60),
    ('business', 'E-commerce', 'e-commerce', 70),
    ('business', 'Digital Businesses', 'digital-businesses', 80),
    ('business', 'Financial Literacy', 'financial-literacy', 90),
    ('business', 'Business Mentorship', 'business-mentorship', 100),
    ('business', 'Business Partnerships', 'business-partnerships', 110),
    ('business', 'Agriculture Businesses', 'agriculture-businesses', 120),
    ('business', 'Technology Startups', 'technology-startups', 130),
    ('business', 'Business Opportunities in Kenya', 'business-opportunities-kenya', 140),

    -- 3. Education & Students
    ('students', 'International Students', 'international-students', 10),
    ('students', 'University Students', 'university-students', 20),
    ('students', 'College Students', 'college-students', 30),
    ('students', 'Scholarships', 'scholarships', 40),
    ('students', 'Study Abroad', 'study-abroad', 50),
    ('students', 'Academic Research', 'academic-research', 60),
    ('students', 'Online Learning', 'online-learning', 70),
    ('students', 'Student Networking', 'student-networking', 80),
    ('students', 'Graduate Students', 'graduate-students', 90),
    ('students', 'Career Guidance', 'career-guidance', 100),
    ('students', 'Academic Mentorship', 'academic-mentorship', 110),
    ('students', 'Educational Opportunities', 'educational-opportunities', 120),

    -- 4. Culture & Heritage
    ('culture-heritage', 'Kenyan Heritage', 'kenyan-heritage', 10),
    ('culture-heritage', 'African Culture', 'african-culture', 20),
    ('culture-heritage', 'Kiswahili', 'kiswahili', 30),
    ('culture-heritage', 'Indigenous Languages', 'indigenous-languages', 40),
    ('culture-heritage', 'Cultural Events', 'cultural-events', 50),
    ('culture-heritage', 'Traditional Music', 'traditional-music', 60),
    ('culture-heritage', 'Traditional Food', 'traditional-food', 70),
    ('culture-heritage', 'Kenyan Traditions', 'kenyan-traditions', 80),
    ('culture-heritage', 'Cultural Preservation', 'cultural-preservation', 90),
    ('culture-heritage', 'Cultural Exchange', 'cultural-exchange', 100),
    ('culture-heritage', 'Diaspora Identity', 'diaspora-identity', 110),

    -- 5. Social & Networking
    ('social-cultural', 'Making Friends', 'making-friends', 10),
    ('social-cultural', 'Kenyan Diaspora Connections', 'kenyan-diaspora-connections', 20),
    ('social-cultural', 'Social Networking', 'social-networking', 30),
    ('social-cultural', 'Local Meetups', 'local-meetups', 40),
    ('social-cultural', 'Community Events', 'community-events', 50),
    ('social-cultural', 'New Arrivals', 'new-arrivals', 60),
    ('social-cultural', 'City Networking', 'city-networking', 70),
    ('social-cultural', 'Social Activities', 'social-activities', 80),
    ('social-cultural', 'Expatriate Connections', 'expatriate-connections', 90),
    ('social-cultural', 'General Discussions', 'general-discussions', 100),

    -- 6. Sports & Fitness
    ('sports', 'Football', 'football', 10),
    ('sports', 'Basketball', 'basketball', 20),
    ('sports', 'Athletics', 'athletics', 30),
    ('sports', 'Running', 'running', 40),
    ('sports', 'Gym and Fitness', 'gym-fitness', 50),
    ('sports', 'Swimming', 'swimming', 60),
    ('sports', 'Cycling', 'cycling', 70),
    ('sports', 'Martial Arts', 'martial-arts', 80),
    ('sports', 'Volleyball', 'volleyball', 90),
    ('sports', 'Sports Discussions', 'sports-discussions', 100),
    ('sports', 'Outdoor Activities', 'outdoor-activities', 110),
    ('sports', 'Fitness Challenges', 'fitness-challenges', 120),

    -- 7. Travel & Adventure
    ('travel', 'International Travel', 'international-travel', 10),
    ('travel', 'Kenyan Tourism', 'kenyan-tourism', 20),
    ('travel', 'Travel Experiences', 'travel-experiences', 30),
    ('travel', 'Travel Companions', 'travel-companions', 40),
    ('travel', 'Adventure', 'adventure', 50),
    ('travel', 'Hiking', 'hiking', 60),
    ('travel', 'Road Trips', 'road-trips', 70),
    ('travel', 'Travel Advice', 'travel-advice', 80),
    ('travel', 'Tourism Business', 'tourism-business', 90),
    ('travel', 'Relocation Experiences', 'relocation-experiences', 100),
    ('travel', 'Travel Photography', 'travel-photography', 110),

    -- 8. Community Support & Volunteering
    ('community-support', 'Charity', 'charity', 10),
    ('community-support', 'Volunteering', 'volunteering', 20),
    ('community-support', 'Fundraising', 'fundraising', 30),
    ('community-support', 'Community Development', 'community-development', 40),
    ('community-support', 'Mentorship Programs', 'mentorship-programs', 50),
    ('community-support', 'Youth Empowerment', 'youth-empowerment', 60),
    ('community-support', 'Newcomer Support', 'newcomer-support', 70),
    ('community-support', 'Humanitarian Activities', 'humanitarian-activities', 80),
    ('community-support', 'Community Projects', 'community-projects', 90),
    ('community-support', 'Social Impact', 'social-impact', 100),

    -- 9. Family & Relationships
    ('family-relationships', 'Parenting', 'parenting', 10),
    ('family-relationships', 'Family Support', 'family-support', 20),
    ('family-relationships', 'Marriage', 'marriage', 30),
    ('family-relationships', 'Relationships', 'relationships', 40),
    ('family-relationships', 'Family Networking', 'family-networking', 50),
    ('family-relationships', 'Raising Children Abroad', 'raising-children-abroad', 60),
    ('family-relationships', 'Family Reunions', 'family-reunions', 70),
    ('family-relationships', 'Family Activities', 'family-activities', 80),
    ('family-relationships', 'Family Relocation', 'family-relocation', 90),

    -- 10. Arts & Creativity
    ('arts-creativity', 'Photography', 'photography', 10),
    ('arts-creativity', 'Videography', 'videography', 20),
    ('arts-creativity', 'Music', 'music', 30),
    ('arts-creativity', 'Film', 'film', 40),
    ('arts-creativity', 'Fashion', 'fashion', 50),
    ('arts-creativity', 'Graphic Design', 'graphic-design', 60),
    ('arts-creativity', 'Writing', 'writing', 70),
    ('arts-creativity', 'Poetry', 'poetry', 80),
    ('arts-creativity', 'Dance', 'dance', 90),
    ('arts-creativity', 'Acting', 'acting', 100),
    ('arts-creativity', 'Digital Art', 'digital-art', 110),
    ('arts-creativity', 'Creative Entrepreneurship', 'creative-entrepreneurship', 120),

    -- 11. Faith & Fellowship
    ('faith', 'Christian Fellowship', 'christian-fellowship', 10),
    ('faith', 'Church Communities', 'church-communities', 20),
    ('faith', 'Bible Study', 'bible-study', 30),
    ('faith', 'Muslim Fellowship', 'muslim-fellowship', 40),
    ('faith', 'Interfaith Dialogue', 'interfaith-dialogue', 50),
    ('faith', 'Prayer Groups', 'prayer-groups', 60),
    ('faith', 'Spiritual Growth', 'spiritual-growth', 70),
    ('faith', 'Religious Events', 'religious-events', 80),
    ('faith', 'Faith-Based Volunteering', 'faith-based-volunteering', 90),

    -- 12. Technology & Innovation
    ('technology', 'Artificial Intelligence', 'artificial-intelligence', 10),
    ('technology', 'Machine Learning', 'machine-learning', 20),
    ('technology', 'Programming', 'programming', 30),
    ('technology', 'Web Development', 'web-development', 40),
    ('technology', 'Mobile Development', 'mobile-development', 50),
    ('technology', 'Cybersecurity', 'cybersecurity', 60),
    ('technology', 'Networking', 'networking', 70),
    ('technology', 'Cloud Computing', 'cloud-computing', 80),
    ('technology', 'Database Management', 'database-management', 90),
    ('technology', 'Open Source', 'open-source', 100),
    ('technology', 'Robotics', 'robotics', 110),
    ('technology', 'Blockchain', 'blockchain', 120),
    ('technology', 'Data Science', 'data-science', 130),
    ('technology', 'Software Engineering', 'software-engineering', 140),
    ('technology', 'Tech Entrepreneurship', 'tech-entrepreneurship', 150)
) as v(category_slug, name, slug, sort_order)
join public.community_categories c on c.slug = v.category_slug
on conflict (category_id, slug) do update
set name = excluded.name,
    sort_order = excluded.sort_order,
    is_active = true,
    updated_at = now();

-- ------------------------------------------------------------------ audiences

insert into public.community_audiences (slug, label, sort_order, is_active)
values
  ('kenyans-abroad', 'Kenyans living abroad', 10, true),
  ('kenyans-in-kenya', 'Kenyans living in Kenya', 20, true),
  ('international-students', 'International students', 30, true),
  ('kenyan-professionals', 'Kenyan professionals', 40, true),
  ('kenyan-entrepreneurs', 'Kenyan entrepreneurs', 50, true),
  ('kenyan-families-abroad', 'Kenyan families abroad', 60, true),
  ('young-professionals', 'Young professionals', 70, true),
  ('students-graduates', 'Students and graduates', 80, true),
  ('business-owners', 'Business owners', 90, true),
  ('technology-enthusiasts', 'Technology enthusiasts', 100, true),
  ('travel-enthusiasts', 'Travel enthusiasts', 110, true),
  ('kenyan-culture-interested', 'Anyone interested in Kenyan culture', 120, true),
  ('general-members', 'General community members', 130, true)
on conflict (slug) do update
set label = excluded.label,
    sort_order = excluded.sort_order,
    is_active = true;

-- ----------------------------------------- interests to categories (matching)

insert into public.community_interest_map (interest_slug, category_slug)
values
  ('community', 'community-support'),
  ('community', 'social-cultural'),
  ('business', 'business'),
  ('business', 'professional'),
  ('technology', 'technology'),
  ('technology', 'professional'),
  ('education', 'students'),
  ('health', 'professional'),
  ('health', 'sports'),
  ('faith', 'faith'),
  ('sports', 'sports'),
  ('music', 'arts-creativity'),
  ('music', 'culture-heritage'),
  ('food', 'culture-heritage'),
  ('food', 'social-cultural'),
  ('culture', 'culture-heritage'),
  ('family', 'family-relationships'),
  ('career', 'professional'),
  ('finance', 'business'),
  ('finance', 'professional'),
  ('law', 'professional'),
  ('arts', 'arts-creativity'),
  ('travel', 'travel')
on conflict (interest_slug, category_slug) do nothing;
