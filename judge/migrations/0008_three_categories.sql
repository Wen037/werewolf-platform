-- The board now has three categories: meetup, chat and bug. Posts from the ones that are gone move to chat.
UPDATE posts SET category = 'chat' WHERE category IN ('review', 'rules', 'board');
